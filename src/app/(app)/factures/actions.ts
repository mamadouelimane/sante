"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str, toInt } from "@/lib/format";
import { BILLING } from "@/lib/types";

type Line = { kind: string; ref_id: string | null; label: string; quantity: number; unit_price: number; base_price?: number };
const KINDS = new Set(["consultation", "service", "forfait", "examen", "autre", "medicament", "sejour", "acte", "supplement"]);
const METHODS = new Set(["especes", "wave", "orange_money", "carte", "assurance", "autre"]);

export async function createInvoice(f: FormData) {
  const staff = await requireRole(BILLING);
  const supabase = await createClient();
  const patient = str(f.get("patient_id"));
  let lines: Line[] = [];
  try {
    lines = (JSON.parse(String(f.get("lines") ?? "[]")) as Line[])
      .filter((l) => KINDS.has(l.kind) && String(l.label ?? "").trim())
      .map((l) => ({
        kind: l.kind, ref_id: l.ref_id || null, label: String(l.label).trim().slice(0, 200),
        quantity: Math.max(1, Math.floor(Number(l.quantity) || 1)), unit_price: Math.max(0, Math.floor(Number(l.unit_price) || 0)),
        ...(l.kind !== "autre" && Number.isFinite(Number(l.base_price)) && l.base_price != null ? { base_price: Math.max(0, Math.floor(Number(l.base_price))) } : {}),
      }));
  } catch { lines = []; }
  const labOrder = str(f.get("lab_order_id"));
  const imagingOrder = str(f.get("imaging_order_id"));
  const retry = (message: string) => `/factures/nouvelle?${new URLSearchParams({
    patient: patient ?? "", ...(labOrder ? { labo: labOrder } : {}),
    ...(imagingOrder ? { imagerie: imagingOrder } : {}), erreur: message,
  })}`;
  if (!patient || lines.length === 0) redirect(retry("lignes"));

  const { data: inv, error } = await supabase.from("invoices").insert({
    clinic_id: staff.clinic_id, patient_id: patient, created_by: staff.id,
    discount: Math.max(0, toInt(f.get("discount"))),
    visit_id: str(f.get("visit_id")), lab_order_id: labOrder, imaging_order_id: imagingOrder,
  }).select("id").single();
  if (error) redirect(retry(error.message));

  const { error: e2 } = await supabase.from("invoice_items").insert(lines.map((l) => ({ ...l, invoice_id: inv.id, clinic_id: staff.clinic_id })));
  if (e2) redirect(`/factures/${inv.id}?erreur=${encodeURIComponent(e2.message)}`);

  const pay = toInt(f.get("pay_amount"));
  const method = String(f.get("pay_method") ?? "especes");
  if (pay > 0 && METHODS.has(method)) {
    const { error: e3 } = await supabase.from("payments").insert({
      invoice_id: inv.id, clinic_id: staff.clinic_id, amount: pay, method, reference: str(f.get("pay_reference")), received_by: staff.id,
    });
    if (e3) redirect(`/factures/${inv.id}?erreur=${encodeURIComponent(e3.message)}`);
  }
  redirect(`/factures/${inv.id}?ok=creee`);
}

export async function addPayment(invoiceId: string, f: FormData) {
  const staff = await requireRole(BILLING);
  const supabase = await createClient();
  const method = String(f.get("method") ?? "especes");
  const amount = toInt(f.get("amount"));
  if (amount <= 0 || !METHODS.has(method)) redirect(`/factures/${invoiceId}?erreur=montant`);
  const { error } = await supabase.from("payments").insert({
    invoice_id: invoiceId, clinic_id: staff.clinic_id, amount, method, reference: str(f.get("reference")), received_by: staff.id,
  });
  if (error) redirect(`/factures/${invoiceId}?erreur=${encodeURIComponent(error.message)}`);
  revalidatePath(`/factures/${invoiceId}`);
  redirect(`/factures/${invoiceId}?ok=paiement`);
}

export async function cancelInvoice(invoiceId: string, f: FormData) {
  await requireRole(["admin"]);
  const supabase = await createClient();
  const reason = str(f.get("reason"));
  if (!reason) redirect(`/factures/${invoiceId}?erreur=motif`);
  const { data, error } = await supabase.from("invoices")
    .update({ status: "annulee", cancel_reason: reason }).eq("id", invoiceId).select("id").maybeSingle();
  if (error || !data) redirect(`/factures/${invoiceId}?erreur=${encodeURIComponent(error?.message ?? "Facture introuvable.")}`);
  revalidatePath(`/factures/${invoiceId}`);
  redirect(`/factures/${invoiceId}?ok=annulee`);
}

const enc = encodeURIComponent;

/** Facture les lignes du séjour encore non facturées. */
export async function billStay(admissionId: string, billingQuery: string | null) {
  await requireRole(BILLING);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("bill_admission_stay", { p_admission: admissionId });
  if (error) {
    const back = billingQuery === null ? `/admissions/${admissionId}` : "/factures/sejours";
    redirect(`${back}?${new URLSearchParams({ ...(billingQuery ? { q: billingQuery } : {}), erreur: error.message })}`);
  }
  redirect(`/factures/${data}?ok=creee`);
}

/** Facture les médicaments délivrés d'une ordonnance (ambulatoire). */
export async function billPrescription(rxId: string) {
  await requireRole(BILLING);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("bill_dispensed_prescription", { p_rx: rxId });
  if (error) redirect(`/prescriptions/${rxId}?erreur=${enc(error.message)}`);
  redirect(`/factures/${data}?ok=creee`);
}

/** Retire ou rétablit la prise en charge d'une facture tant qu'elle n'est pas transmise. */
export async function toggleCoverage(invoiceId: string) {
  await requireRole(["admin", "caisse"]);
  const supabase = await createClient();
  const { data: inv } = await supabase.from("invoices").select("id, patient_id, payer_id, payer_status, paid").eq("id", invoiceId).single();
  if (!inv || !["na", "a_envoyer"].includes(inv.payer_status)) redirect(`/factures/${invoiceId}?erreur=${enc("Facture déjà transmise à l'organisme.")}`);
  if (inv.payer_id) {
    await supabase.from("invoices").update({ payer_id: null, coverage_rate: 0, payer_status: "na", no_coverage: true }).eq("id", invoiceId);
  } else {
    const { data: p } = await supabase.from("patients").select("payer_id, coverage_rate, rights_until").eq("id", inv.patient_id).single();
    const ok = p?.payer_id && p.coverage_rate > 0 && (!p.rights_until || p.rights_until >= new Date().toISOString().slice(0, 10));
    if (!ok) redirect(`/factures/${invoiceId}?erreur=${enc("Le patient n'a pas de droits ouverts.")}`);
    await supabase.from("invoices").update({ payer_id: p!.payer_id, coverage_rate: p!.coverage_rate, payer_status: "a_envoyer", no_coverage: false }).eq("id", invoiceId);
  }
  revalidatePath(`/factures/${invoiceId}`);
  redirect(`/factures/${invoiceId}?ok=couverture`);
}

export async function resubmit(invoiceId: string) {
  await requireRole(["admin", "caisse"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("resubmit_invoice", { p_invoice: invoiceId });
  redirect(`/factures/${invoiceId}${error ? `?erreur=${enc(error.message)}` : "?ok=renvoyee"}`);
}

/** Gratuité de l'État appliquée à la main (césarienne, dialyse…) avec le justificatif présenté. */
export async function applyFreeCare(invoiceId: string, f: FormData) {
  await requireRole(["admin", "caisse"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("apply_free_care", { p_invoice: invoiceId, p_scheme: str(f.get("scheme")), p_proof: str(f.get("proof")) ?? "" });
  if (error) redirect(`/factures/${invoiceId}?erreur=${enc(error.message)}`);
  revalidatePath(`/factures/${invoiceId}`);
  redirect(`/factures/${invoiceId}?ok=gratuite`);
}

/** Soins externes : facture en une fois les analyses, examens d'imagerie, interventions et actes non encore facturés. */
export async function billPending(patientId: string, back = "/factures/a-facturer") {
  await requireRole(BILLING);
  const supabase = await createClient();
  const { data: id, error } = await supabase.rpc("bill_external_acts", { p_patient: patientId });
  if (error) redirect(`${back}?erreur=${enc(error.message)}`);
  revalidatePath("/factures/a-facturer");
  redirect(`/factures/${id}?ok=creee`);
}

export async function seedActs() {
  await requireRole(["admin", "caisse", "comptable", "direction"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("seed_billable_acts");
  redirect(`/factures/a-facturer?vue=catalogue&${error ? `erreur=${enc(error.message)}` : "ok=catalogue"}`);
}

export async function saveAct(f: FormData) {
  await requireRole(["admin", "caisse", "comptable", "direction"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("save_billable_act", { p_code: str(f.get("code")) ?? "", p_label: str(f.get("label")) ?? "", p_category: str(f.get("category")) ?? "autre",
    p_price: Math.round(Number(String(f.get("price") ?? "").replace(/\s/g, ""))) || 0, p_active: f.get("active") !== "0" });
  redirect(`/factures/a-facturer?vue=catalogue&${error ? `erreur=${enc(error.message.includes("check") ? "Code : 2 à 12 lettres majuscules, chiffres ou tirets." : error.message)}` : "ok=acte"}`);
}

/** Échéancier : le reste à payer est réparti en échéances, rappelées au patient avant et après chaque date. */
export async function createPaymentPlan(invoiceId: string, f: FormData) {
  await requireRole(["admin", "caisse", "comptable"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("create_payment_plan", {
    p_invoice: invoiceId, p_count: toInt(f.get("count")), p_first: String(f.get("first") ?? ""), p_every_days: toInt(f.get("every"), 30), p_note: str(f.get("note")) ?? "",
  });
  if (error) redirect(`/factures/${invoiceId}?erreur=${encodeURIComponent(error.message)}`);
  revalidatePath(`/factures/${invoiceId}`);
  redirect(`/factures/${invoiceId}?ok=echeancier`);
}

export async function cancelPaymentPlan(invoiceId: string, planId: string) {
  await requireRole(["admin", "caisse", "comptable"]);
  const supabase = await createClient();
  const { error } = await supabase.from("payment_plans").update({ status: "annule" }).eq("id", planId).eq("status", "actif");
  if (error) redirect(`/factures/${invoiceId}?erreur=${encodeURIComponent(error.message)}`);
  revalidatePath(`/factures/${invoiceId}`);
  redirect(`/factures/${invoiceId}?ok=echeancier_annule`);
}
