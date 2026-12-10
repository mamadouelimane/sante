"use server";
import { redirect } from "next/navigation";
import { cookies, headers } from "next/headers";
import { appointmentServiceSlug, publicServices } from "@/lib/public-services";
import { createServiceClient } from "@/lib/supabase/server";
import { PORTAL_COOKIE, clientIp, codeHash, normCode, openSession, portalSession, sha256 } from "@/lib/portal";
import { appUrl, createSession, type Account, type Provider, resolveAccount } from "@/lib/mobile-money";

const MAX_FAILS = 8;

export async function portalLogin(f: FormData) {
  const appointments = f.get("vue") === "rendez-vous";
  const service = appointments ? appointmentServiceSlug(f.get("service")) : null;
  const loginQuery = appointments ? "&vue=rendez-vous" + (service ? `&service=${service}` : "") : "";
  const file = String(f.get("file") ?? "").trim().toUpperCase();
  const code = normCode(String(f.get("code") ?? ""));
  const db = createServiceClient();
  const ip = await clientIp();
  const since = new Date(Date.now() - 15 * 60000).toISOString();
  const { count } = await db.from("patient_portal_attempts").select("id", { count: "exact", head: true }).eq("ip", ip).eq("ok", false).gte("at", since);
  if ((count ?? 0) >= MAX_FAILS) redirect(`/portail?erreur=bloque${loginQuery}`);
  let ok = false, patient: { id: string; clinic_id: string } | null = null;
  if (file && code.length === 8) {
    const { data: acc } = await db.from("patient_portal_accounts").select("patient_id, clinic_id, active, logins").eq("code_hash", codeHash(code)).maybeSingle();
    if (acc?.active) {
      const { data: p } = await db.from("patients").select("id, clinic_id, file_number, deceased_at").eq("id", acc.patient_id).maybeSingle();
      if (p && !p.deceased_at && String(p.file_number).toUpperCase() === file) {
        ok = true; patient = { id: p.id, clinic_id: p.clinic_id };
        await db.from("patient_portal_accounts").update({ last_login_at: new Date().toISOString(), logins: (acc.logins ?? 0) + 1 }).eq("patient_id", p.id);
      }
    }
  }
  await db.from("patient_portal_attempts").insert({ ip, ok });
  if (!ok || !patient) redirect(`/portail?erreur=identifiants${loginQuery}`);
  await openSession(patient.id, patient.clinic_id);
  redirect(appointments ? "/portail/espace?" + loginQuery.slice(1) : "/portail/espace");
}

export async function portalLogout() {
  const jar = await cookies();
  const token = jar.get(PORTAL_COOKIE)?.value;
  if (token) await createServiceClient().from("patient_portal_sessions").update({ ended_at: new Date().toISOString() }).eq("token_hash", sha256(token));
  jar.delete({ name: PORTAL_COOKIE, path: "/portail" });
  redirect("/portail?info=deconnecte");
}

/** Paiement par le patient : lien Wave / Orange Money pour le reste à payer d'une de ses factures. */
export async function portalPay(invoiceId: string, provider: Provider) {
  const s = await portalSession();
  if (!s) redirect("/portail?erreur=session");
  if (!["wave", "orange_money"].includes(provider)) redirect("/portail/espace?vue=factures&erreur=operateur");
  const db = createServiceClient();
  const { data: inv } = await db.from("invoices").select("id, number, total, payer_amount, paid, status, patient_id, clinic_id").eq("id", invoiceId).maybeSingle();
  if (!inv || inv.patient_id !== s!.patient_id || inv.status === "annulee") redirect("/portail/espace?vue=factures&erreur=facture");
  const remaining = inv!.total - inv!.payer_amount - inv!.paid;
  if (remaining <= 0) redirect("/portail/espace?vue=factures&erreur=reglee");
  const { data: acc } = await db.from("payment_accounts").select("*").eq("clinic_id", inv!.clinic_id).eq("provider", provider).maybeSingle();
  if (!acc?.enabled) redirect("/portail/espace?vue=factures&erreur=operateur");
  await db.from("payment_requests").update({ status: "annulee", error: "Remplacée par une nouvelle demande (portail)" })
    .eq("invoice_id", inv!.id).eq("provider", provider).eq("status", "en_attente");
  const { data: r, error } = await db.from("payment_requests").insert({ clinic_id: inv!.clinic_id, invoice_id: inv!.id, provider, mode: acc!.mode, amount: remaining })
    .select("id, public_token").single();
  if (error || !r) redirect("/portail/espace?vue=factures&erreur=paiement");
  const h = await headers();
  const base = appUrl(h.get("origin") ?? `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`);
  try {
    const sess = await createSession(resolveAccount(acc as Account) as Account, { id: r!.id, amount: remaining, publicToken: r!.public_token, invoiceNumber: inv!.number }, base);
    await db.from("payment_requests").update({ provider_ref: sess.ref, checkout_url: sess.url, notif_token: sess.notifToken ?? null, ...(sess.expiresAt ? { expires_at: sess.expiresAt } : {}) }).eq("id", r!.id);
  } catch (e) {
    await db.from("payment_requests").update({ status: "echouee", error: (e as Error).message }).eq("id", r!.id);
    redirect("/portail/espace?vue=factures&erreur=paiement");
  }
  redirect(`/payer/${r!.public_token}`);
}

/** Réservation d'un créneau libre par le patient connecté. */
export async function portalBook(doctorId: string, startAt: string, service: string | null, f: FormData) {
  const slug = appointmentServiceSlug(service);
  const specialty = slug ? publicServices.get(slug) : undefined;
  const context = slug ? `&service=${slug}` : "";
  const back = `/portail/espace?vue=rendez-vous${context}`;
  const s = await portalSession();
  if (!s) redirect(`/portail?erreur=session&vue=rendez-vous${context}`);

  const db = createServiceClient();
  if (specialty) {
    const { data: doctor } = await db.from("profiles")
      .select("department:departments!profiles_department_id_fkey!inner(code, active, clinic_id)")
      .eq("clinic_id", s.clinic_id).eq("id", doctorId).eq("active", true)
      .eq("department.code", specialty.departmentCode).eq("department.active", true)
      .eq("department.clinic_id", s.clinic_id).maybeSingle();
    if (!doctor) redirect(back + "&erreur_rdv=" + encodeURIComponent("Ce médecin n’est plus disponible pour ce service."));
  }

  const { data: id, error } = await db.rpc("book_online", {
    p_clinic: s.clinic_id, p_patient: s.patient_id, p_doctor: doctorId, p_start: startAt,
    p_source: "portail", p_reason: String(f.get("reason") ?? "") || null,
  });
  if (error || typeof id !== "string") {
    redirect(`${back}&medecin=${doctorId}&erreur_rdv=${encodeURIComponent(error?.message ?? "La réservation n’a pas pu être confirmée.")}`);
  }
  redirect(`${back}&ok=rdv&rdv=${encodeURIComponent(id)}#confirmation`);
}
export async function portalCancel(appointmentId: string) {
  const s = await portalSession();
  if (!s) redirect("/portail?erreur=session");
  const { error } = await createServiceClient().rpc("cancel_online", { p_clinic: s!.clinic_id, p_patient: s!.patient_id, p_appointment: appointmentId });
  if (error) redirect(`/portail/espace?vue=rendez-vous&erreur_rdv=${encodeURIComponent(error.message)}`);
  redirect("/portail/espace?vue=rendez-vous&ok=annule");
}
