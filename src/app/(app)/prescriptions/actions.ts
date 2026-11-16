"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";
import { checkPrescription, type DrugRef } from "@/lib/drug-safety";

type Line = { drugId: string; dose: string; route: string; frequency: string; duration: number; quantity: number; instructions?: string };
const enc = encodeURIComponent;

export async function createPrescription(f: FormData) {
  const staff = await requireRole(["admin", "medecin"]);
  const supabase = await createClient();
  const patient_id = str(f.get("patient_id"))!;
  const back = (m: string): never => redirect(`/prescriptions/nouvelle?patient=${patient_id}${f.get("visit_id") ? `&visite=${f.get("visit_id")}` : ""}${f.get("admission_id") ? `&sejour=${f.get("admission_id")}` : ""}&erreur=${enc(m)}`);
  let lines: Line[] = [];
  try { lines = JSON.parse(String(f.get("lines") ?? "[]")); } catch { back("Ordonnance illisible."); }
  lines = lines.filter((l) => l.drugId);
  if (lines.length === 0) back("Ajoutez au moins un médicament.");
  for (const l of lines) {
    if (!l.dose?.trim() || !l.frequency?.trim()) back("Chaque ligne doit préciser la dose et la fréquence.");
    if (!(l.quantity > 0) || !(l.duration > 0)) back("Quantité et durée doivent être supérieures à zéro.");
  }
  // contrôle définitif côté serveur, sur les données de la base
  const [{ data: p }, { data: drugs }, { data: activeItems }] = await Promise.all([
    supabase.from("patients").select("allergies").eq("id", patient_id).single(),
    supabase.from("drugs").select("id, dci, name, allergens, high_risk").in("id", lines.map((l) => l.drugId)),
    supabase.from("prescription_items").select("drug:drugs(id, dci, name, allergens, high_risk), prescription:prescriptions!inner(patient_id, status)")
      .eq("prescription.patient_id", patient_id).in("prescription.status", ["a_dispenser", "partielle", "dispensee"]),
  ]);
  const byId = new Map((drugs ?? []).map((d) => [d.id, d as DrugRef]));
  const current = ((activeItems ?? []) as unknown as { drug: DrugRef }[]).map((x) => x.drug);
  const alerts = checkPrescription(p?.allergies ?? [], lines.map((l) => byId.get(l.drugId)!).filter(Boolean), current);
  const override = str(f.get("override"));
  if (alerts.some((a) => a.level === "danger") && !override) back("Alerte bloquante : justifiez la prescription ou modifiez-la.");

  const { data: rx, error } = await supabase.from("prescriptions").insert({
    clinic_id: staff.clinic_id, patient_id, prescriber_id: staff.id,
    visit_id: str(f.get("visit_id")), admission_id: str(f.get("admission_id")),
    notes: str(f.get("notes")), alerts_overridden: override && alerts.length ? `${override} — ${alerts.map((a) => a.text).join(" ")}` : null,
  }).select("id").single();
  if (error) back(error.message);
  const { error: e2 } = await supabase.from("prescription_items").insert(lines.map((l) => ({
    clinic_id: staff.clinic_id, prescription_id: rx!.id, drug_id: l.drugId, dose: l.dose.trim(), route: l.route || "orale",
    frequency: l.frequency.trim(), duration_days: Math.round(l.duration), quantity: Math.round(l.quantity), instructions: l.instructions?.trim() || null,
  })));
  if (e2) { await supabase.from("prescriptions").delete().eq("id", rx!.id); back(e2.message); }
  revalidatePath("/pharmacie");
  redirect(`/prescriptions/${rx!.id}?ok=cree`);
}

export async function cancelPrescription(id: string) {
  await requireRole(["admin", "medecin"]);
  const supabase = await createClient();
  const { data } = await supabase.from("prescriptions").select("status").eq("id", id).single();
  if (data?.status !== "a_dispenser") redirect(`/prescriptions/${id}?erreur=${enc("Une ordonnance déjà (partiellement) délivrée ne peut plus être annulée.")}`);
  await supabase.from("prescriptions").update({ status: "annulee" }).eq("id", id);
  revalidatePath("/pharmacie");
  redirect(`/prescriptions/${id}?ok=annulee`);
}

export async function dispense(id: string, f: FormData) {
  await requireRole(["admin", "pharmacie"]);
  const supabase = await createClient();
  let n = 0;
  for (const [k, v] of f.entries()) {
    if (!k.startsWith("qty_")) continue;
    const q = parseInt(String(v), 10);
    if (!(q > 0)) continue;
    const { error } = await supabase.rpc("dispense_item", { p_item: k.slice(4), p_qty: q });
    if (error) redirect(`/prescriptions/${id}?erreur=${enc(error.message)}`);
    n += q;
  }
  revalidatePath("/pharmacie");
  redirect(`/prescriptions/${id}?ok=${n ? "delivre" : "rien"}`);
}
