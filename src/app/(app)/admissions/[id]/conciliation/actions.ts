"use server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";

const W = ["admin", "medecin", "pharmacie"] as const;
const go = (adm: string, q: string): never => redirect(`/admissions/${adm}/conciliation?${q}`);
const enc = encodeURIComponent;

/** Ouvre la conciliation ; elle est pré-remplie avec ce que le dossier sait déjà du patient. */
export async function startReconciliation(admissionId: string, kind: "entree" | "sortie") {
  await requireRole([...W]);
  const supabase = await createClient();
  const { data: adm } = await supabase.from("admissions").select("id, patient_id, admitted_at").eq("id", admissionId).single();
  if (!adm) go(admissionId, "erreur=Séjour introuvable.");
  const { data: rec, error } = await supabase.from("med_reconciliations").insert({ admission_id: admissionId, kind }).select("id").single();
  if (error) go(admissionId, `erreur=${enc(error.code === "23505" ? "Cette conciliation existe déjà." : error.message)}`);
  type L = { drug_id: string | null; label: string; dose: string | null; frequency: string | null; source: string; decision?: string | null };
  const lines: L[] = [];
  if (kind === "entree") {
    // traitements de ville connus : ordonnances des 4 derniers mois dont la durée n'est pas écoulée à l'entrée
    const since = new Date(new Date(adm!.admitted_at).getTime() - 120 * 86_400_000).toISOString();
    const { data } = await supabase.from("prescription_items").select("dose, frequency, duration_days, drug:drugs(id, dci, strength, form), rx:prescriptions!inner(patient_id, status, created_at, admission_id)")
      .eq("rx.patient_id", adm!.patient_id).is("rx.admission_id", null).neq("rx.status", "annulee").gte("rx.created_at", since);
    const seen = new Set<string>();
    for (const i of (data ?? []) as unknown as { dose: string; frequency: string; duration_days: number; drug: { id: string; dci: string; strength: string | null; form: string }; rx: { created_at: string } }[]) {
      const end = new Date(i.rx.created_at).getTime() + (i.duration_days + 1) * 86_400_000;
      if (end < new Date(adm!.admitted_at).getTime() || seen.has(i.drug.id)) continue;
      seen.add(i.drug.id);
      lines.push({ drug_id: i.drug.id, label: `${i.drug.dci} ${i.drug.strength ?? ""} (${i.drug.form})`.replace(/\s+/g, " "), dose: i.dose, frequency: i.frequency, source: "ordonnance" });
    }
  } else {
    // sortie : traitements d'entrée conservés + traitements instaurés pendant le séjour
    const { data: entry } = await supabase.from("med_reconciliations").select("items:med_reconciliation_items(drug_id, label, dose, new_dose, frequency, decision)").eq("admission_id", admissionId).eq("kind", "entree").maybeSingle();
    for (const i of ((entry?.items ?? []) as { drug_id: string | null; label: string; dose: string | null; new_dose: string | null; frequency: string | null; decision: string | null }[]))
      if (i.decision !== "arreter") lines.push({ drug_id: i.drug_id, label: i.label, dose: i.new_dose || i.dose, frequency: i.frequency, source: "patient" });
    const { data: hosp } = await supabase.from("prescription_items").select("dose, frequency, drug:drugs(id, dci, strength, form), rx:prescriptions!inner(admission_id, status)").eq("rx.admission_id", admissionId).neq("rx.status", "annulee");
    const have = new Set(lines.map((l) => l.drug_id).filter(Boolean));
    for (const i of (hosp ?? []) as unknown as { dose: string; frequency: string; drug: { id: string; dci: string; strength: string | null; form: string } }[]) {
      if (have.has(i.drug.id)) continue;
      have.add(i.drug.id);
      lines.push({ drug_id: i.drug.id, label: `${i.drug.dci} ${i.drug.strength ?? ""} (${i.drug.form})`.replace(/\s+/g, " "), dose: i.dose, frequency: i.frequency, source: "hospitalisation" });
    }
  }
  if (lines.length) await supabase.from("med_reconciliation_items").insert(lines.map((l) => ({ ...l, reconciliation_id: rec!.id })));
  go(admissionId, `ok=ouverte&n=${lines.length}`);
}

export async function addReconciliationItem(admissionId: string, recId: string, f: FormData) {
  await requireRole([...W]);
  const supabase = await createClient();
  const drugId = str(f.get("drug_id"));
  let label = str(f.get("label"));
  if (drugId) {
    const { data: d } = await supabase.from("drugs").select("dci, strength, form").eq("id", drugId).single();
    if (d) label = `${d.dci} ${d.strength ?? ""} (${d.form})`.replace(/\s+/g, " ");
  }
  if (!label) go(admissionId, "erreur=Choisissez un médicament du catalogue ou saisissez son nom.");
  const { error } = await supabase.from("med_reconciliation_items").insert({ reconciliation_id: recId, drug_id: drugId, label, dose: str(f.get("dose")), frequency: str(f.get("frequency")),
    source: str(f.get("source")) ?? "patient", decision: str(f.get("decision")) });
  if (error) go(admissionId, `erreur=${enc(error.message.includes("row-level") ? "Conciliation déjà validée : elle ne se modifie plus." : error.message)}`);
  go(admissionId, "ok=ligne");
}

export async function decideItem(admissionId: string, itemId: string, f: FormData) {
  await requireRole([...W]);
  const supabase = await createClient();
  const decision = str(f.get("decision"));
  if (decision === "modifier" && !str(f.get("new_dose"))) go(admissionId, "erreur=Indiquez la nouvelle posologie.");
  const { error, count } = await supabase.from("med_reconciliation_items").update({ decision, new_dose: str(f.get("new_dose")), unintended: f.get("unintended") === "1", comment: str(f.get("comment")) }, { count: "exact" }).eq("id", itemId);
  if (error || !count) go(admissionId, `erreur=${enc("Conciliation déjà validée : elle ne se modifie plus.")}`);
  go(admissionId, "ok=decision");
}

export async function removeItem(admissionId: string, itemId: string) {
  await requireRole([...W]);
  const supabase = await createClient();
  await supabase.from("med_reconciliation_items").delete().eq("id", itemId);
  go(admissionId, "ok=retire");
}

export async function validateReconciliation(admissionId: string, recId: string) {
  await requireRole(["admin", "medecin"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("validate_reconciliation", { p_id: recId });
  if (error) go(admissionId, `erreur=${enc(error.message)}`);
  go(admissionId, "ok=validee");
}
