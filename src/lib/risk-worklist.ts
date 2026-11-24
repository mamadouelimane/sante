import type { SupabaseClient } from "@supabase/supabase-js";
import { news2 } from "./news2";
import { resultRows } from "./portal";

// Liste de travail des patients à risque : signaux calculés à partir des données déjà saisies, triés par gravité.
export type Signal = "news2" | "constantes" | "biologie" | "sejour" | "reamission" | "denutrition" | "sans_diagnostic";
export const SIGNAL_LABEL: Record<Signal, string> = {
  news2: "Score de détérioration (NEWS2)", constantes: "Constantes non relevées", biologie: "Résultat biologique anormal", sejour: "Sortie prévue dépassée",
  reamission: "Réhospitalisation en moins de 30 jours", denutrition: "Risque de dénutrition", sans_diagnostic: "Pas de diagnostic codé après 48 h",
};
export type Flag = { signal: Signal; level: number; text: string };
export type RiskRow = { admissionId: string; patientId: string; name: string; file: string; ward: string; wardId: string; bed: string; day: number; flags: Flag[]; score: number };

const H = 3600e3;

export async function riskWorklist(db: SupabaseClient, wardId?: string | null): Promise<RiskRow[]> {
  let q = db.from("admissions").select("id, patient_id, admitted_at, expected_discharge, ward_id, ward:wards(name), bed:beds(number), patient:patients(first_name, last_name, file_number)").eq("status", "en_cours");
  if (wardId) q = q.eq("ward_id", wardId);
  const { data: adms } = await q;
  type A = { id: string; patient_id: string; admitted_at: string; expected_discharge: string | null; ward_id: string; ward: { name: string } | null; bed: { number: string } | null; patient: { first_name: string; last_name: string; file_number: string } | null };
  const list = ((adms ?? []) as unknown as A[]).filter((a) => a.patient);
  if (!list.length) return [];
  const ids = list.map((a) => a.id), pids = list.map((a) => a.patient_id);
  const since48 = new Date(Date.now() - 48 * H).toISOString();
  const [{ data: vit }, { data: labs }, { data: prev }, { data: nut }, { data: dx }, { data: acks }] = await Promise.all([
    db.from("vitals").select("admission_id, taken_at, sys, hr, rr, spo2, o2, temp, consciousness").in("admission_id", ids).order("taken_at", { ascending: false }),
    db.from("lab_orders").select("patient_id, created_at, items:lab_order_items(id, test_name, parameters), result:lab_results(results, validated_at)").in("patient_id", pids).eq("status", "validee").gte("created_at", since48),
    db.from("admissions").select("patient_id, discharged_at").in("patient_id", pids).not("discharged_at", "is", null).gte("discharged_at", new Date(Date.now() - 30 * 24 * H).toISOString()),
    db.from("nutrition_assessments").select("admission_id, assessed_at, risk, nrs_score").in("admission_id", ids).order("assessed_at", { ascending: false }),
    db.from("diagnoses").select("admission_id").in("admission_id", ids).neq("status", "errone"),
    db.from("risk_acks").select("admission_id, signal, level, acked_at").in("admission_id", ids).gte("acked_at", new Date(Date.now() - 12 * H).toISOString()),
  ]);
  const out: RiskRow[] = [];
  for (const a of list) {
    const flags: Flag[] = [];
    const vs = (vit ?? []).filter((v) => v.admission_id === a.id);
    const last = vs[0];
    if (last) {
      const s = news2(last);
      if (s.risk === "eleve") flags.push({ signal: "news2", level: 3, text: `NEWS2 ${s.score} : risque élevé, avis médical urgent` });
      else if (s.risk === "moyen") flags.push({ signal: "news2", level: 2, text: `NEWS2 ${s.score} : surveillance rapprochée` });
      const age = (Date.now() - new Date(last.taken_at).getTime()) / H;
      if (age > 12) flags.push({ signal: "constantes", level: age > 24 ? 2 : 1, text: `Dernières constantes il y a ${Math.floor(age)} h` });
    } else if ((Date.now() - new Date(a.admitted_at).getTime()) / H > 4) flags.push({ signal: "constantes", level: 2, text: "Aucune constante depuis l'admission" });
    type L = { patient_id: string; items: { test_name: string; parameters: { name: string; unit?: string; min?: number; max?: number }[] | null }[]; result: { results: Record<string, Record<string, string>> } | { results: Record<string, Record<string, string>> }[] | null };
    const abn: string[] = [];
    for (const l of ((labs ?? []) as unknown as L[]).filter((x) => x.patient_id === a.patient_id)) {
      const res = Array.isArray(l.result) ? l.result[0] : l.result;
      for (const it of l.items ?? []) {
        const vals = res?.results?.[(it as unknown as { id: string }).id];
        for (const r of resultRows(it.parameters, vals)) if (r.flag) abn.push(`${r.name} ${r.value}${r.unit ? ` ${r.unit}` : ""} (${r.flag})`);
      }
    }
    if (abn.length) flags.push({ signal: "biologie", level: abn.length >= 3 ? 2 : 1, text: abn.slice(0, 3).join(", ") + (abn.length > 3 ? "…" : "") });
    if (a.expected_discharge && new Date(a.expected_discharge).getTime() < Date.now() - 24 * H) {
      const d = Math.floor((Date.now() - new Date(a.expected_discharge).getTime()) / (24 * H));
      flags.push({ signal: "sejour", level: d > 3 ? 2 : 1, text: `Sortie prévue dépassée de ${d} j` });
    }
    if ((prev ?? []).some((p) => p.patient_id === a.patient_id && new Date(p.discharged_at!).getTime() < new Date(a.admitted_at).getTime())) flags.push({ signal: "reamission", level: 1, text: "Sorti il y a moins de 30 jours" });
    const n = (nut ?? []).find((x) => x.admission_id === a.id);
    if (n && n.risk === "eleve") flags.push({ signal: "denutrition", level: 1, text: `Dépistage nutritionnel : ${n.risk}${n.nrs_score !== null ? ` (NRS ${n.nrs_score})` : ""}` });
    if ((Date.now() - new Date(a.admitted_at).getTime()) / H > 48 && !(dx ?? []).some((d) => d.admission_id === a.id)) flags.push({ signal: "sans_diagnostic", level: 1, text: "Aucun diagnostic CIM-10 au dossier" });
    // un signal pris en charge disparaît 12 h, sauf s'il s'est aggravé depuis
    const kept = flags.filter((f) => !(acks ?? []).some((k) => k.admission_id === a.id && k.signal === f.signal && k.level >= f.level));
    if (!kept.length) continue;
    out.push({ admissionId: a.id, patientId: a.patient_id, name: `${a.patient!.first_name} ${a.patient!.last_name}`, file: a.patient!.file_number, ward: a.ward?.name ?? "", wardId: a.ward_id,
      bed: a.bed?.number ?? "—", day: Math.floor((Date.now() - new Date(a.admitted_at).getTime()) / (24 * H)), flags: kept.sort((x, y) => y.level - x.level),
      score: kept.reduce((s, f) => s + f.level * (f.signal === "news2" ? 3 : 1), 0) });
  }
  return out.sort((x, y) => y.score - x.score);
}
