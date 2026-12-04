import type { SupabaseClient } from "@supabase/supabase-js";

const d = (s: string) => new Date(s).toLocaleDateString("fr-FR", { timeZone: "UTC" });

/**
 * Brouillon de compte rendu de sortie assemblé à partir du séjour : motif et dates, diagnostics, interventions, imagerie
 * (conclusions), analyses réalisées, traitements prescrits pendant le séjour. Le médecin le relit, le corrige et le complète
 * (évolution, traitement de sortie, rendez-vous) : rien n'est enregistré sans sa validation.
 */
export async function dischargeDraft(db: SupabaseClient, admissionId: string): Promise<string> {
  const { data: a } = await db.from("admissions").select("patient_id, admitted_at, reason, ward:wards(name)").eq("id", admissionId).single();
  if (!a) return "";
  const since = a.admitted_at as string;
  const [{ data: dx }, { data: su }, { data: im }, { data: lo }, { data: rx }] = await Promise.all([
    db.from("diagnoses").select("code, label, rank").eq("admission_id", admissionId).neq("status", "errone").order("rank", { ascending: false }),
    db.from("surgeries").select("procedure, scheduled_at, status").eq("admission_id", admissionId).neq("status", "annulee").order("scheduled_at"),
    db.from("imaging_orders").select("exam_name, performed_at, conclusion, status").eq("admission_id", admissionId).in("status", ["realisee", "validee"]).order("performed_at"),
    db.from("lab_orders").select("created_at, items:lab_order_items(test_name)").eq("patient_id", a.patient_id).gte("created_at", since).order("created_at"),
    db.from("prescriptions").select("created_at, items:prescription_items(dose, frequency, duration_days, route, drug:drugs(name))").eq("admission_id", admissionId).neq("status", "annulee").order("created_at"),
  ]);
  const out: string[] = [];
  out.push(`Hospitalisé(e) le ${d(since)}${(a.ward as unknown as { name: string } | null)?.name ? ` en ${(a.ward as unknown as { name: string }).name}` : ""} pour : ${a.reason ?? "motif à préciser"}.`);
  if (dx?.length) out.push(`Diagnostics : ${dx.map((x) => `${x.label ?? ""}${x.code ? ` (${x.code})` : ""}`).join(" ; ")}.`);
  if (su?.length) out.push(`Intervention(s) : ${su.map((s) => `${s.procedure} le ${d(s.scheduled_at as string)}`).join(" ; ")}.`);
  if (im?.length) out.push(`Imagerie : ${im.map((i) => `${i.exam_name}${i.performed_at ? ` (${d(i.performed_at as string)})` : ""}${i.conclusion ? ` : ${String(i.conclusion).trim()}` : ""}`).join(" ; ")}.`);
  const tests = [...new Set((lo ?? []).flatMap((o) => ((o.items ?? []) as { test_name: string }[]).map((t) => t.test_name)))];
  if (tests.length) out.push(`Analyses réalisées : ${tests.join(", ")} (résultats dans le dossier).`);
  const meds = [...new Set((rx ?? []).flatMap((p) => ((p.items ?? []) as unknown as { dose: string | null; frequency: string | null; duration_days: number | null; drug: { name: string } | null }[])
    .map((i) => [i.drug?.name, i.dose, i.frequency, i.duration_days ? `${i.duration_days} j` : null].filter(Boolean).join(" "))))];
  if (meds.length) out.push(`Traitements pendant le séjour : ${meds.join(" ; ")}.`);
  out.push("Évolution : [à compléter]");
  out.push("Traitement de sortie : [à compléter]");
  out.push("Suivi et rendez-vous de contrôle : [à compléter]");
  return out.join("\n");
}
