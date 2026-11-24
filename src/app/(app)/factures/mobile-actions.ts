"use server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { toInt } from "@/lib/format";
import { BILLING } from "@/lib/types";
import { appUrl, createSession, fetchStatus, type Account, type Provider, resolveAccount } from "@/lib/mobile-money";

const back = (id: string, q: string) => redirect(`/factures/${id}?${q}`);
const msg = (s: string) => encodeURIComponent(s);

async function account(clinicId: string, provider: Provider) {
  const { data } = await createServiceClient().from("payment_accounts").select("*").eq("clinic_id", clinicId).eq("provider", provider).maybeSingle();
  return data ? (resolveAccount(data as Account) as Account) : null;
}

export async function requestMobilePayment(invoiceId: string, f: FormData) {
  const staff = await requireRole(BILLING);
  const provider = String(f.get("provider")) as Provider;
  if (!["wave", "orange_money"].includes(provider)) back(invoiceId, `erreur=${msg("Opérateur inconnu.")}`);
  const acc = await account(staff.clinic_id, provider);
  if (!acc?.enabled) back(invoiceId, `erreur=${msg("Ce moyen de paiement n'est pas configuré (Paramètres › Paiement mobile).")}`);
  const supabase = await createClient();
  const { data: inv } = await supabase.from("invoices").select("id, number, total, payer_amount, paid, status").eq("id", invoiceId).maybeSingle();
  if (!inv || inv.status === "annulee") back(invoiceId, `erreur=${msg("Facture introuvable ou annulée.")}`);
  const remaining = inv!.total - inv!.payer_amount - inv!.paid;
  const amount = toInt(f.get("amount"), remaining);
  if (amount <= 0 || amount > remaining) back(invoiceId, `erreur=${msg(`Montant invalide : le reste à payer est de ${remaining} FCFA.`)}`);
  // une seule demande en attente par facture et par opérateur
  await supabase.from("payment_requests").update({ status: "annulee", error: "Remplacée par une nouvelle demande" })
    .eq("invoice_id", invoiceId).eq("provider", provider).eq("status", "en_attente");
  const { data: r, error } = await supabase.from("payment_requests")
    .insert({ clinic_id: staff.clinic_id, invoice_id: invoiceId, provider, mode: acc!.mode, amount, created_by: staff.id })
    .select("id, public_token").single();
  if (error) back(invoiceId, `erreur=${msg(error.message)}`);
  const h = await headers();
  const base = appUrl(h.get("origin") ?? `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`);
  let failure: string | null = null;
  try {
    const s = await createSession(acc!, { id: r!.id, amount, publicToken: r!.public_token, invoiceNumber: inv!.number }, base);
    await supabase.from("payment_requests").update({
      provider_ref: s.ref, checkout_url: s.url, notif_token: s.notifToken ?? null,
      ...(s.expiresAt ? { expires_at: s.expiresAt } : {}),
    }).eq("id", r!.id);
  } catch (e) {
    failure = (e as Error).message;
    await supabase.from("payment_requests").update({ status: "echouee", error: failure }).eq("id", r!.id);
  }
  revalidatePath(`/factures/${invoiceId}`);
  back(invoiceId, failure ? `erreur=${msg(failure)}` : "ok=lien");
}

/** Rapprochement manuel : on interroge l'opérateur si la confirmation n'est pas arrivée. */
export async function checkMobilePayment(invoiceId: string, requestId: string) {
  const staff = await requireRole(BILLING);
  const supabase = await createClient();
  const { data: r } = await supabase.from("payment_requests").select("id, provider, provider_ref, amount, status").eq("id", requestId).maybeSingle();
  if (!r?.provider_ref) back(invoiceId, `erreur=${msg("Demande introuvable.")}`);
  const acc = await account(staff.clinic_id, r!.provider as Provider);
  if (!acc) back(invoiceId, `erreur=${msg("Compte opérateur non configuré.")}`);
  if (acc!.mode === "test") back(invoiceId, "ok=attente");
  let outcome: string;
  try {
    const s = await fetchStatus(acc!, { id: r!.id, provider_ref: r!.provider_ref!, amount: r!.amount });
    const db = createServiceClient();
    if (s.state === "payee") await db.rpc("confirm_payment_request", { p_request: r!.id, p_amount: s.amount ?? r!.amount, p_tx: s.tx ?? null, p_raw: s.raw ?? null });
    else if (s.state !== "en_attente") await db.rpc("fail_payment_request", { p_request: r!.id, p_status: s.state, p_error: "Constaté auprès de l'opérateur", p_raw: s.raw ?? null });
    outcome = s.state === "payee" ? "ok=paiement" : "ok=attente";
  } catch (e) {
    outcome = `erreur=${msg((e as Error).message)}`;
  }
  revalidatePath(`/factures/${invoiceId}`);
  back(invoiceId, outcome);
}

export async function cancelMobilePayment(invoiceId: string, requestId: string) {
  await requireRole(BILLING);
  const supabase = await createClient();
  await supabase.from("payment_requests").update({ status: "annulee", error: "Annulée à la caisse" }).eq("id", requestId).eq("status", "en_attente");
  revalidatePath(`/factures/${invoiceId}`);
  back(invoiceId, "ok=lien_annule");
}
