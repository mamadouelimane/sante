"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";
import { checkPrescription, currentDrugs, type DrugRef } from "@/lib/drug-safety";

import { isAntibiotic } from "@/lib/antibiotics";
import { CHILD_MAX_MONTHS, checkPediatricDoses, childContext, type DoseRule } from "@/lib/pediatric-dose";
import { afterSave, retryUrl } from "@/lib/retour";

type Line = { drugId: string; dose: string; route: string; frequency: string; duration: number; quantity: number; instructions?: string; indication?: string };
const enc = encodeURIComponent;

export async function createPrescription(f: FormData) {
  const staff = await requireRole(["admin", "medecin"]);
  const supabase = await createClient();
  const patient_id = str(f.get("patient_id"))!;
  const back = (m: string): never => redirect(retryUrl(f, patient_id, `/prescriptions/nouvelle?patient=${patient_id}${f.get("visit_id") ? `&visite=${f.get("visit_id")}` : ""}${f.get("admission_id") ? `&sejour=${f.get("admission_id")}` : ""}&erreur=${enc(m)}`));
  let lines: Line[] = [];
  try { lines = JSON.parse(String(f.get("lines") ?? "[]")); } catch { back("Ordonnance illisible."); }
  lines = lines.filter((l) => l.drugId);
  if (lines.length === 0) back("Ajoutez au moins un médicament.");
  for (const l of lines) {
    if (!l.dose?.trim() || !l.frequency?.trim()) back("Chaque ligne doit préciser la dose et la fréquence.");
    if (!(l.quantity > 0) || !(l.duration > 0)) back("Quantité et durée doivent être supérieures à zéro.");
  }
  // contrôle définitif côté serveur, sur les données de la base
  const [{ data: p }, { data: drugs }, { data: activeItems }, { data: vit }, { data: rules }] = await Promise.all([
    supabase.from("patients").select("allergies, birth_date").eq("id", patient_id).single(),
    supabase.from("drugs").select("id, dci, name, allergens, high_risk, atc, strength, form").in("id", lines.map((l) => l.drugId)),
    supabase.from("prescription_items").select("duration_days, drug:drugs(id, dci, name, allergens, high_risk), prescription:prescriptions!inner(patient_id, status, created_at)")
      .eq("prescription.patient_id", patient_id).in("prescription.status", ["a_dispenser", "partielle", "dispensee"]).gte("prescription.created_at", new Date(Date.now() - 120 * 86_400_000).toISOString()),
    supabase.from("vitals").select("weight, taken_at").eq("patient_id", patient_id).not("weight", "is", null).order("taken_at", { ascending: false }).limit(3),
    supabase.from("pediatric_dose_rules").select("dci_key, label, route_group, kind, min_mg_kg_dose, max_mg_kg_dose, max_mg_kg_day, max_mg_dose, max_mg_day, min_age_months, bands, note, clinic_id, active"),
  ]);
  const byId = new Map((drugs ?? []).map((d) => [d.id, d as DrugRef]));
  // bon usage des antibiotiques : l'indication est obligatoire
  const noIndication = lines.filter((l) => isAntibiotic(byId.get(l.drugId)?.atc) && !l.indication?.trim()).map((l) => byId.get(l.drugId)!.dci);
  if (noIndication.length) back(`Indiquez pourquoi l'antibiotique est prescrit : ${noIndication.join(", ")}.`);
  const current = currentDrugs(activeItems);
  const child = childContext(p?.birth_date ?? null, vit);
  const peds = child.ageMonths !== null && child.ageMonths < CHILD_MAX_MONTHS
    ? checkPediatricDoses(child, lines.filter((l) => byId.has(l.drugId)).map((l) => {
        const d = byId.get(l.drugId)! as DrugRef & { strength: string | null; form: string };
        return { drugId: l.drugId, dci: d.dci, strength: d.strength, form: d.form, dose: l.dose, frequency: l.frequency, route: l.route || "orale" };
      }), (rules ?? []) as DoseRule[]).alerts
    : [];
  // doses maximales de l'adulte : contrôle unique en base (rx_dose_check), aussi appliqué à l'enregistrement
  const doseAlerts = (await Promise.all(lines.map(async (l) => {
    const { data } = await supabase.rpc("rx_dose_check", { p_patient: patient_id, p_drug: l.drugId, p_dose: l.dose, p_freq: l.frequency });
    return data ? { level: "danger" as const, drugId: l.drugId, text: `Dose maximale dépassée : ${data}.` } : null;
  }))).filter((x): x is NonNullable<typeof x> => !!x);
  const alerts = [...checkPrescription(p?.allergies ?? [], lines.map((l) => byId.get(l.drugId)!).filter(Boolean), current), ...peds, ...doseAlerts];
  const override = str(f.get("override"));
  if (alerts.some((a) => a.level === "danger") && !override) back(`Alerte bloquante : ${alerts.filter((a) => a.level === "danger").map((a) => a.text).join(" ")} Justifiez la prescription ou modifiez-la.`);

  const { data: rx, error } = await supabase.from("prescriptions").insert({
    clinic_id: staff.clinic_id, patient_id, prescriber_id: staff.id,
    visit_id: str(f.get("visit_id")), admission_id: str(f.get("admission_id")),
    notes: str(f.get("notes")), alerts_overridden: override && alerts.length ? `${override} — ${alerts.map((a) => a.text).join(" ")}` : null,
  }).select("id").single();
  if (error) back(error.message);
  const { error: e2 } = await supabase.from("prescription_items").insert(lines.map((l) => ({
    clinic_id: staff.clinic_id, prescription_id: rx!.id, drug_id: l.drugId, dose: l.dose.trim(), route: l.route || "orale",
    frequency: l.frequency.trim(), duration_days: Math.round(l.duration), quantity: Math.round(l.quantity), instructions: l.instructions?.trim() || null,
    indication: isAntibiotic(byId.get(l.drugId)?.atc) ? l.indication!.trim() : null,
  })));
  if (e2) { await supabase.from("prescriptions").delete().eq("id", rx!.id); back(e2.message); }
  revalidatePath("/pharmacie");
  // modèle facultatif : la posologie est conservée, l'indication aussi (elle reste modifiable à chaque usage)
  const tplName = str(f.get("template_name"));
  if (tplName) {
    const { error: e3 } = await supabase.from("prescription_templates").insert({
      clinic_id: staff.clinic_id, created_by: staff.id, name: tplName, shared: f.get("template_shared") === "1",
      lines: lines.map((l) => ({ drugId: l.drugId, dose: l.dose.trim(), route: l.route || "orale", frequency: l.frequency.trim(), duration: Math.round(l.duration),
        quantity: Math.round(l.quantity), instructions: l.instructions?.trim() ?? "", indication: l.indication?.trim() ?? "" })),
    });
    if (e3) redirect(`/prescriptions/${rx!.id}?ok=cree&erreur=${enc(e3.code === "23505" ? `Ordonnance enregistrée, mais un modèle « ${tplName} » existe déjà.` : e3.message)}`);
    redirect(`/prescriptions/${rx!.id}?ok=cree_modele`);
  }
  redirect(afterSave(f, patient_id, "ordonnance", `/prescriptions/${rx!.id}?ok=cree`));
}

export async function cancelPrescription(id: string) {
  await requireRole(["admin", "medecin"]);
  const supabase = await createClient();
  const { data, error } = await supabase.from("prescriptions").update({ status: "annulee" })
    .eq("id", id).eq("status", "a_dispenser").select("id").maybeSingle();
  if (error || !data) redirect(`/prescriptions/${id}?erreur=${enc(error?.message ?? "Cette ordonnance ne peut plus être annulée.")}`);
  revalidatePath("/pharmacie");
  redirect(`/prescriptions/${id}?ok=annulee`);
}

export async function dispense(id: string, f: FormData) {
  await requireRole(["admin", "pharmacie"]);
  const supabase = await createClient();
  const lines: { item: string; quantity: number; expected: number }[] = [];
  for (const [k, v] of f.entries()) {
    if (!k.startsWith("qty_")) continue;
    const item = k.slice(4);
    const raw = String(v).trim();
    if (!raw || raw === "0") continue;
    const expected = String(f.get(`expected_${item}`) ?? "");
    if (!/^\d+$/.test(raw) || Number(raw) > 2147483647 || !/^\d+$/.test(expected) || Number(expected) > 2147483647) {
      redirect(`/prescriptions/${id}?erreur=${enc("Vérifiez les quantités entières et rechargez l’ordonnance.")}`);
    }
    lines.push({ item, quantity: Number(raw), expected: Number(expected) });
  }
  if (!lines.length) redirect(`/prescriptions/${id}?ok=rien`);
  const { error } = await supabase.rpc("dispense_prescription", { p_rx: id, p_lines: lines });
  if (error) redirect(`/prescriptions/${id}?erreur=${enc(error.message)}`);
  revalidatePath("/pharmacie");
  redirect(`/prescriptions/${id}?ok=delivre`);
}

export async function deleteTemplate(id: string) {
  await requireRole(["admin", "medecin"]);
  const supabase = await createClient();
  const { error, count } = await supabase.from("prescription_templates").delete({ count: "exact" }).eq("id", id);
  if (error || !count) redirect(`/prescriptions/types?erreur=${enc("Vous ne pouvez supprimer que vos propres modèles.")}`);
  revalidatePath("/prescriptions/types");
  redirect("/prescriptions/types?ok=supprime");
}

export async function toggleTemplateShare(id: string, shared: boolean) {
  await requireRole(["admin", "medecin"]);
  const supabase = await createClient();
  const { error, count } = await supabase.from("prescription_templates").update({ shared }, { count: "exact" }).eq("id", id);
  if (error || !count) redirect(`/prescriptions/types?erreur=${enc("Vous ne pouvez modifier que vos propres modèles.")}`);
  revalidatePath("/prescriptions/types");
  redirect("/prescriptions/types?ok=partage");
}
