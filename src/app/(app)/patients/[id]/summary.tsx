import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { dateFr } from "@/lib/format";

/**
 * Résumé du patient en tête du dossier (inspiré de l'interface « calme » d'Oracle Health et des synthèses d'Expanse) :
 * en quelques lignes, ce qu'il faut savoir avant d'agir — problèmes actifs, constantes et leur tendance, résultats
 * anormaux récents, traitements en cours, prochaine étape. Assemblé à partir des données du dossier (sans IA),
 * chaque ligne renvoie à sa source. Réservé aux rôles cliniques.
 */
type V = { taken_at: string; sys: number | null; dia: number | null; hr: number | null; spo2: number | null; temp: number | null; weight: number | null; news2: number | null };
const VITALS: { k: keyof V; label: string; unit: string; fmt?: (n: number) => string }[] = [
  { k: "sys", label: "TA", unit: "mmHg" }, { k: "hr", label: "FC", unit: "/min" }, { k: "spo2", label: "SpO₂", unit: "%" },
  { k: "temp", label: "T°", unit: "°C", fmt: (n) => n.toLocaleString("fr-FR", { maximumFractionDigits: 1 }) },
  { k: "weight", label: "Poids", unit: "kg", fmt: (n) => n.toLocaleString("fr-FR", { maximumFractionDigits: 1 }) },
];

export async function PatientSummary({ id, conditions }: { id: string; conditions: string[] }) {
  const supabase = await createClient();
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const today = new Date().toISOString().slice(0, 10);
  const [dx, vit, labs, rx, next] = await Promise.all([
    supabase.from("diagnoses").select("code, label, chronic, certainty").eq("patient_id", id).eq("status", "actif").order("chronic", { ascending: false }).order("created_at", { ascending: false }).limit(6),
    supabase.from("vitals").select("taken_at, sys, dia, hr, spo2, temp, weight, news2").eq("patient_id", id).order("taken_at", { ascending: false }).limit(2),
    supabase.from("lab_result_values").select("order_id, parameter, value_text, value_num, unit, flag, critical, recorded_at").eq("patient_id", id)
      .in("flag", ["H", "L", "HH", "LL"]).gte("recorded_at", since).order("recorded_at", { ascending: false }).limit(5),
    supabase.from("prescription_items").select("dose, frequency, duration_days, drug:drugs(dci), prescription:prescriptions!inner(id, patient_id, status, created_at)")
      .eq("prescription.patient_id", id).in("prescription.status", ["a_dispenser", "partielle", "dispensee"]).gte("prescription.created_at", new Date(Date.now() - 90 * 86_400_000).toISOString()).limit(40),
    supabase.from("appointments").select("start_at, reason").eq("patient_id", id).eq("status", "prevu").gte("start_at", new Date().toISOString()).order("start_at").limit(1).maybeSingle(),
  ]);
  const problems = [
    ...((dx.data ?? []) as { code: string | null; label: string; chronic: boolean; certainty: string | null }[]).map((d) => `${d.label}${d.code ? ` (${d.code})` : ""}${d.chronic ? " · chronique" : ""}${d.certainty === "presume" ? " · présumé" : ""}`),
    ...conditions.filter(Boolean),
  ];
  const [v0, v1] = (vit.data ?? []) as V[];
  const trend = (k: keyof V) => {
    const a = v0?.[k] as number | null | undefined, b = v1?.[k] as number | null | undefined;
    if (a == null || b == null || a === b) return "";
    return a > b ? " ↑" : " ↓";
  };
  // traitements encore en cours : prescrits il y a moins de leur durée
  const current = new Map<string, string>();
  for (const it of (rx.data ?? []) as unknown as { dose: string | null; frequency: string | null; duration_days: number | null; drug: { dci: string } | null; prescription: { created_at: string } }[]) {
    const end = new Date(+new Date(it.prescription.created_at) + (it.duration_days ?? 0) * 86_400_000).toISOString().slice(0, 10);
    if (!it.drug || end < today || current.has(it.drug.dci)) continue;
    current.set(it.drug.dci, [it.dose, it.frequency].filter(Boolean).join(", "));
  }
  const abnormal = (labs.data ?? []) as { order_id: string; parameter: string; value_text: string | null; value_num: number | null; unit: string | null; flag: string; critical: boolean | null; recorded_at: string }[];
  const n = next.data as { start_at: string; reason: string | null } | null;
  const empty = !problems.length && !v0 && !abnormal.length && !current.size && !n;
  const row = (label: string, body: React.ReactNode, key: string) => (
    <div className="grid gap-1 py-2 sm:grid-cols-[11rem_1fr]" data-resume={key}>
      <dt className="text-xs font-semibold text-muted">{label}</dt><dd className="text-sm">{body}</dd>
    </div>
  );
  return (
    <section aria-labelledby="resume-titre" className="rounded-[var(--radius-card)] border border-line bg-surface px-5 py-3" data-patient-summary>
      <h2 id="resume-titre" className="text-[17px] font-semibold">En bref</h2>
      {empty ? <p className="py-2 text-sm text-muted">Rien à signaler pour l&apos;instant : aucun problème actif, constante, résultat anormal ni traitement en cours.</p> : (
        <dl className="divide-y divide-line">
          {problems.length > 0 && row("Problèmes actifs", problems.join(" · "), "problemes")}
          {v0 && row("Dernières constantes", <>
            {VITALS.filter((x) => v0[x.k] != null).map((x) => {
              const val = v0[x.k] as number;
              const shown = x.k === "sys" && v0.dia != null ? `${val}/${v0.dia}` : x.fmt ? x.fmt(val) : String(val);
              return <span key={x.k} className="mr-3 whitespace-nowrap">{x.label} {shown} {x.unit}{trend(x.k)}{" "}</span>;
            })}
            {v0.news2 != null && <span className={`mr-3 whitespace-nowrap font-semibold ${v0.news2 >= 5 ? "text-danger" : ""}`}>NEWS2 {v0.news2}{trend("news2")}</span>}
            <span className="text-xs text-muted">le {dateFr(v0.taken_at)}{v1 ? " · flèche : évolution depuis la mesure précédente" : ""}</span>
          </>, "constantes")}
          {abnormal.length > 0 && row("Résultats anormaux (30 j)", <ul className="flex flex-col gap-0.5">{abnormal.map((r, i) => (
            <li key={i}><Link href={`/labo/${r.order_id}`} className={r.critical || r.flag.length === 2 ? "font-semibold text-danger" : ""}>
              {r.parameter} {r.value_num != null ? r.value_num.toLocaleString("fr-FR") : r.value_text}{r.unit ? ` ${r.unit}` : ""} {r.flag.startsWith("H") ? "↑" : "↓"}{r.critical ? " · critique" : ""}
            </Link> <span className="text-xs text-muted">{dateFr(r.recorded_at)}</span></li>))}</ul>, "resultats")}
          {current.size > 0 && row("Traitements en cours", [...current].slice(0, 6).map(([d, how]) => `${d}${how ? ` (${how})` : ""}`).join(" · "), "traitements")}
          {n && row("Prochaine étape", `Rendez-vous le ${dateFr(n.start_at)}${n.reason ? ` · ${n.reason}` : ""}`, "prochaine")}
        </dl>)}
    </section>
  );
}
