"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str, toInt } from "@/lib/format";
import { BILLING } from "@/lib/types";

type Unbilled = { kind: string; ref_id: string; label: string; quantity: number; unit_price: number; done_at: string; source: string };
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
  if (!patient || lines.length === 0) redirect(`/factures/nouvelle?patient=${patient ?? ""}&erreur=lignes`);

  const { data: inv, error } = await supabase.from("invoices").insert({
    clinic_id: staff.clinic_id, patient_id: patient, created_by: staff.id,
    discount: Math.max(0, toInt(f.get("discount"))),
    visit_id: str(f.get("visit_id")), lab_order_id: str(f.get("lab_order_id")), imaging_order_id: str(f.get("imaging_order_id")),
  }).select("id").single();
  if (error) redirect(`/factures/nouvelle?patient=${patient}&erreur=${encodeURIComponent(error.message)}`);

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
  await supabase.from("invoices").update({ status: "annulee", cancel_reason: reason }).eq("id", invoiceId);
  revalidatePath(`/factures/${invoiceId}`);
  redirect(`/factures/${invoiceId}?ok=annulee`);
}

const enc = encodeURIComponent;

/** Quantités déjà facturées (hors factures annulées) pour des références données. */
async function billedQty(supabase: Awaited<ReturnType<typeof createClient>>, refIds: string[]) {
  const m = new Map<string, number>();
  if (!refIds.length) return m;
  const { data } = await supabase.from("invoice_items").select("ref_id, quantity, invoice:invoices!inner(status)").in("ref_id", refIds).neq("invoice.status", "annulee");
  for (const r of data ?? []) m.set(r.ref_id!, (m.get(r.ref_id!) ?? 0) + r.quantity);
  return m;
}

async function insertInvoice(supabase: Awaited<ReturnType<typeof createClient>>, staffId: string, clinicId: string, patientId: string,
  lines: Line[], extra: Record<string, string | null>) {
  const { data: inv, error } = await supabase.from("invoices").insert({ clinic_id: clinicId, patient_id: patientId, created_by: staffId, ...extra }).select("id").single();
  if (error) return { error: error.message };
  const { error: e2 } = await supabase.from("invoice_items").insert(lines.map((l) => ({ ...l, invoice_id: inv.id, clinic_id: clinicId })));
  if (e2) { await supabase.from("invoices").delete().eq("id", inv.id); return { error: e2.message }; }
  return { id: inv.id as string };
}

/** Facture le séjour : journées non encore facturées + médicaments délivrés pendant le séjour. */
export async function billStay(admissionId: string) {
  const staff = await requireRole(BILLING);
  const supabase = await createClient();
  const { data: a } = await supabase.from("admissions").select("id, patient_id, admitted_at, discharged_at, ward:wards(name, daily_rate)").eq("id", admissionId).single();
  if (!a) redirect(`/admissions/${admissionId}?erreur=${enc("Séjour introuvable.")}`);
  const ward = a.ward as unknown as { name: string; daily_rate: number };
  const days = Math.max(1, Math.ceil((new Date(a.discharged_at ?? Date.now()).getTime() - new Date(a.admitted_at).getTime()) / 86_400_000));
  const { data: rxItems } = await supabase.from("prescription_items")
    .select("id, dispensed, drug:drugs(dci, form, strength, price), prescription:prescriptions!inner(admission_id, status)")
    .eq("prescription.admission_id", admissionId).gt("dispensed", 0);
  const items = (rxItems ?? []) as unknown as { id: string; dispensed: number; drug: { dci: string; form: string; strength: string | null; price: number } }[];
  // journées par unité et catégorie de chambre (transferts compris), suppléments, lit accompagnant, forfait d'admission
  const { data: sc } = await supabase.rpc("stay_charges", { p_admission: admissionId });
  const stay = (sc ?? []) as { ref: string; kind: string; label: string; days: number; unit_price: number }[];
  const billed = await billedQty(supabase, [admissionId, ...items.map((i) => i.id), ...stay.map((x) => x.ref)]);
  const lines: Line[] = [];
  if (stay.length) {
    let legacy = billed.get(admissionId) ?? 0; // journées facturées avant la tarification par catégorie
    for (const x of stay) {
      let left = x.days - (billed.get(x.ref) ?? 0);
      if (x.kind === "sejour" && legacy > 0) { const used = Math.min(legacy, left); left -= used; legacy -= used; }
      if (left > 0 && x.unit_price > 0) lines.push({ kind: x.kind, ref_id: x.ref, label: x.label, quantity: x.kind === "forfait" ? 1 : left, unit_price: x.unit_price });
    }
  } else {
    const dayLeft = days - (billed.get(admissionId) ?? 0);
    if (dayLeft > 0) lines.push({ kind: "sejour", ref_id: admissionId, label: `Journées d'hospitalisation — ${ward.name}`, quantity: dayLeft, unit_price: ward.daily_rate });
  }
  for (const i of items) {
    const left = i.dispensed - (billed.get(i.id) ?? 0);
    if (left > 0) lines.push({ kind: "medicament", ref_id: i.id, label: `${i.drug.dci} ${i.drug.form} ${i.drug.strength ?? ""}`.trim(), quantity: left, unit_price: i.drug.price });
  }
  // analyses, imagerie, interventions et actes du séjour non encore facturés
  const { data: extra } = await supabase.rpc("unbilled_items", { p_patient: a.patient_id, p_admission: admissionId });
  for (const u of (extra ?? []) as Unbilled[]) lines.push({ kind: u.kind, ref_id: u.ref_id, label: u.label, quantity: u.quantity, unit_price: u.unit_price, base_price: u.unit_price });
  if (!lines.length) redirect(`/admissions/${admissionId}?erreur=${enc("Tout est déjà facturé pour ce séjour.")}`);
  const r = await insertInvoice(supabase, staff.id, staff.clinic_id, a.patient_id, lines, { admission_id: admissionId });
  if (r.error) redirect(`/admissions/${admissionId}?erreur=${enc(r.error)}`);
  redirect(`/factures/${r.id}?ok=creee`);
}

/** Facture les médicaments délivrés d'une ordonnance (ambulatoire). */
export async function billPrescription(rxId: string) {
  const staff = await requireRole(BILLING);
  const supabase = await createClient();
  const { data: rx } = await supabase.from("prescriptions").select("id, patient_id, number, items:prescription_items(id, dispensed, drug:drugs(dci, form, strength, price))").eq("id", rxId).single();
  if (!rx) redirect(`/prescriptions/${rxId}?erreur=${enc("Ordonnance introuvable.")}`);
  const items = rx.items as unknown as { id: string; dispensed: number; drug: { dci: string; form: string; strength: string | null; price: number } }[];
  const billed = await billedQty(supabase, items.map((i) => i.id));
  const lines: Line[] = items.filter((i) => i.dispensed - (billed.get(i.id) ?? 0) > 0).map((i) => ({
    kind: "medicament", ref_id: i.id, label: `${i.drug.dci} ${i.drug.form} ${i.drug.strength ?? ""}`.trim(), quantity: i.dispensed - (billed.get(i.id) ?? 0), unit_price: i.drug.price,
  }));
  if (!lines.length) redirect(`/prescriptions/${rxId}?erreur=${enc("Rien à facturer : aucun médicament délivré non facturé.")}`);
  const r = await insertInvoice(supabase, staff.id, staff.clinic_id, rx.patient_id, lines, { prescription_id: rxId });
  if (r.error) redirect(`/prescriptions/${rxId}?erreur=${enc(r.error)}`);
  redirect(`/factures/${r.id}?ok=creee`);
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
  const staff = await requireRole(BILLING);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("unbilled_items", { p_patient: patientId, p_admission: null });
  if (error) redirect(`${back}?erreur=${enc(error.message)}`);
  const lines: Line[] = ((data ?? []) as Unbilled[]).map((u) => ({ kind: u.kind, ref_id: u.ref_id, label: u.label, quantity: u.quantity, unit_price: u.unit_price, base_price: u.unit_price }));
  if (!lines.length) redirect(`${back}?erreur=${enc("Rien à facturer pour ce patient.")}`);
  const r = await insertInvoice(supabase, staff.id, staff.clinic_id, patientId, lines, {});
  if (r.error) redirect(`${back}?erreur=${enc(r.error)}`);
  revalidatePath("/factures/a-facturer");
  redirect(`/factures/${r.id}?ok=creee`);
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
