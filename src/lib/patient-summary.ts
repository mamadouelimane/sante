// Synthèse du dossier présentée au soignant : faits tirés du dossier, sans interprétation ni texte généré.
// Chaque ligne indique sa date pour que le médecin juge de sa fraîcheur.
import type { SupabaseClient } from "@supabase/supabase-js";
import { age } from "@/lib/format";

export type SummarySection = { title: string; items: string[] };
export type Summary = { headline: string; alerts: string[]; sections: SummarySection[]; sources: number };

const d = (s: string | null | undefined) => (s ? new Date(s).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "2-digit" }) : "");

export async function buildSummary(db: SupabaseClient, patientId: string, currentVisit?: string): Promise<Summary | null> {
  const since90 = new Date(Date.now() - 90 * 864e5).toISOString();
  const since365 = new Date(Date.now() - 365 * 864e5).toISOString();
  const [{ data: p }, { data: dx }, { data: visits }, { data: rx }, { data: vit }, { data: labs }, { data: adm }] = await Promise.all([
    db.from("patients").select("sex, birth_date, allergies, conditions, blood_group, deceased_at").eq("id", patientId).maybeSingle(),
    db.from("diagnoses").select("code, label, chronic, status, created_at").eq("patient_id", patientId).neq("status", "errone").order("created_at", { ascending: false }).limit(40),
    db.from("opd_visits").select("id, visit_date, reason, notes:opd_notes(diagnosis)").eq("patient_id", patientId).eq("status", "terminee").order("visit_date", { ascending: false }).limit(6),
    db.from("prescriptions").select("created_at, items:prescription_items(dose, frequency, duration_days, drug:drugs(name))").eq("patient_id", patientId).gte("created_at", since90).order("created_at", { ascending: false }).limit(5),
    db.from("vitals").select("taken_at, sys, dia, hr, temp, spo2, weight, news2, glucose").eq("patient_id", patientId).order("taken_at", { ascending: false }).limit(1),
    db.from("lab_orders").select("created_at, items:lab_order_items(id, test_name), res:lab_results(results, validated_at)").eq("patient_id", patientId).order("created_at", { ascending: false }).limit(4),
    db.from("admissions").select("admitted_at, reason, diagnosis").eq("patient_id", patientId).gte("admitted_at", since365).order("admitted_at", { ascending: false }),
  ]);
  if (!p) return null;
  const alerts: string[] = [];
  const sections: SummarySection[] = [];
  let sources = 0;

  const allergies = (p.allergies as string[] | null) ?? [];
  if (allergies.length) alerts.push(`Allergies : ${allergies.join(", ")}`);
  if (p.deceased_at) alerts.push(`Décès enregistré le ${d(p.deceased_at)}`);

  // problèmes au long cours (dédoublonnés par code), puis épisodes récents
  const seen = new Set<string>();
  const chronic = (dx ?? []).filter((x) => x.chronic && x.status !== "resolu" && !seen.has(x.code) && seen.add(x.code)).map((x) => `${x.code} ${x.label}`);
  const declared = ((p.conditions as string[] | null) ?? []).filter(Boolean);
  if (chronic.length || declared.length) sections.push({ title: "Problèmes au long cours", items: [...chronic, ...declared.map((c) => `${c} (déclaré)`)] });
  sources += chronic.length + declared.length;

  const past = (visits ?? []).filter((v) => v.id !== currentVisit).slice(0, 4).map((v) => {
    const n = (v.notes as unknown as { diagnosis: string | null } | { diagnosis: string | null }[] | null);
    const diag = Array.isArray(n) ? n[0]?.diagnosis : n?.diagnosis;
    return `${d(v.visit_date)} — ${diag || v.reason || "consultation"}`;
  });
  if (past.length) sections.push({ title: "Dernières consultations", items: past });
  sources += past.length;
  const recent30 = (visits ?? []).filter((v) => v.id !== currentVisit && Date.now() - new Date(v.visit_date).getTime() < 30 * 864e5).length;
  if (recent30 >= 3) alerts.push(`${recent30} consultations dans les 30 derniers jours`);

  if ((adm ?? []).length) {
    sections.push({ title: "Hospitalisations (12 mois)", items: adm!.map((a) => `${d(a.admitted_at)} — ${a.diagnosis || a.reason || "hospitalisation"}`) });
    sources += adm!.length;
  }

  type Item = { dose: string | null; frequency: string | null; duration_days: number | null; drug: { name: string } | null };
  const meds = new Map<string, string>();
  for (const r of rx ?? []) for (const it of (r.items as unknown as Item[]) ?? []) {
    const name = it.drug?.name; if (!name || meds.has(name)) continue;
    const end = it.duration_days ? new Date(new Date(r.created_at).getTime() + it.duration_days * 864e5) : null;
    meds.set(name, `${name}${it.dose ? ` ${it.dose}` : ""}${it.frequency ? `, ${it.frequency}` : ""} — prescrit le ${d(r.created_at)}${end ? (end.getTime() > Date.now() ? ` (en cours jusqu'au ${d(end.toISOString())})` : " (terminé)") : ""}`);
  }
  if (meds.size) { sections.push({ title: "Traitements des 90 derniers jours", items: [...meds.values()] }); sources += meds.size; }

  const v = vit?.[0];
  if (v) {
    const parts = [v.sys && v.dia ? `TA ${v.sys}/${v.dia}` : null, v.hr ? `FC ${v.hr}` : null, v.temp ? `T° ${v.temp}` : null, v.spo2 ? `SpO₂ ${v.spo2} %` : null, v.weight ? `${v.weight} kg` : null, v.glucose ? `glycémie ${v.glucose}` : null, v.news2 != null ? `NEWS2 ${v.news2}` : null].filter(Boolean);
    if (parts.length) { sections.push({ title: `Dernières constantes (${d(v.taken_at)})`, items: [parts.join(" · ")] }); sources++; }
    if ((v.sys ?? 0) >= 160 || (v.dia ?? 0) >= 100) alerts.push(`Tension élevée au dernier relevé (${v.sys}/${v.dia}, ${d(v.taken_at)})`);
    if ((v.news2 ?? 0) >= 5) alerts.push(`Score NEWS2 de ${v.news2} au dernier relevé`);
  }

  const labLines: string[] = [];
  for (const o of labs ?? []) {
    const res = (Array.isArray(o.res) ? o.res[0] : o.res) as { results: Record<string, Record<string, string>> | null; validated_at: string | null } | null;
    if (!res?.validated_at || !res.results) continue;
    for (const it of (o.items as unknown as { id: string; test_name: string }[]) ?? []) {
      const r = res.results[it.id]; if (!r) continue;
      labLines.push(`${d(res.validated_at)} — ${it.test_name} : ${Object.entries(r).map(([k, val]) => `${k} ${val}`).join(", ")}`);
    }
  }
  if (labLines.length) { sections.push({ title: "Derniers résultats validés", items: labLines.slice(0, 6) }); sources += labLines.length; }

  const a = age(p.birth_date);
  const headline = [p.sex === "F" ? "Femme" : p.sex === "M" ? "Homme" : "Patient", a !== null ? `${a} ans` : null, p.blood_group ? `groupe ${p.blood_group}` : null,
    chronic.length ? `suivi pour ${chronic.slice(0, 2).map((c) => c.replace(/^\S+\s/, "").replace(/, sans précision/, "").toLowerCase()).join(" et ")}` : null].filter(Boolean).join(", ");
  return { headline, alerts, sections, sources };
}
