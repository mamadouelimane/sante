import Link from "next/link";
import { notFound } from "next/navigation";
import { Card, PageHeader } from "@/components/ui";
import { PrintButton } from "@/components/print-button";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { fullName } from "@/lib/format";
import { VENT, gcs, map, type IcuObs } from "@/lib/icu";

const ROWS: [string, (o: IcuObs) => string | number | null][] = [
  ["PA", (o) => (o.sys ? `${o.sys}/${o.dia ?? "?"}` : null)], ["PAM", (o) => map(o)], ["FC", (o) => o.hr], ["SpO₂", (o) => o.spo2], ["FR", (o) => o.rr],
  ["T °C", (o) => (o.temp != null ? String(o.temp).replace(".", ",") : null)], ["Glasgow", (o) => gcs(o)], ["RASS", (o) => o.rass],
  ["Ventilation", (o) => (o.vent_mode ? VENT[o.vent_mode] ?? o.vent_mode : null)], ["FiO₂", (o) => o.fio2], ["PEP", (o) => o.peep],
  ["Glycémie", (o) => (o.glycemia != null ? String(o.glycemia).replace(".", ",") : null)],
];
const KIND: Record<string, string> = { perfusion: "Perfusions", boisson: "Boissons", alimentation: "Alimentation", transfusion: "Transfusions", diurese: "Diurèse", drain: "Drains", vomissement: "Vomissements", selles: "Selles", aspiration: "Aspirations", autre: "Autres" };

/** Pancarte horaire des 24 dernières heures (une colonne par heure) et bilan entrées-sorties cumulé, détaillé par type. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  await requireRole(["admin", "medecin", "infirmier", "direction", "qualite"]);
  const { id } = await params;
  const supabase = await createClient();
  const since = new Date(Date.now() - 24 * 3600_000);
  const { data: a } = await supabase.from("admissions").select("id, patient:patients(first_name, last_name, file_number)").eq("id", id).maybeSingle();
  if (!a) notFound();
  const [{ data: obsRaw }, { data: fl }] = await Promise.all([
    supabase.from("icu_obs").select("observed_at, gcs_e, gcs_v, gcs_m, rass, sys, dia, hr, spo2, temp, rr, vent_mode, fio2, peep, glycemia, intake_ml, output_ml, urine_ml").eq("admission_id", id).gte("observed_at", since.toISOString()).order("observed_at"),
    supabase.from("fluid_entries").select("at, direction, kind, volume_ml").eq("admission_id", id).gte("at", since.toISOString()).order("at"),
  ]);
  const obs = (obsRaw ?? []) as IcuObs[];
  // 24 colonnes horaires se terminant à l'heure en cours ; une case montre la dernière mesure de l'heure
  const h0 = new Date(); h0.setUTCMinutes(0, 0, 0);
  const hours = Array.from({ length: 24 }, (_, i) => new Date(+h0 - (23 - i) * 3600_000));
  const inHour = (d: string, h: Date) => { const t = +new Date(d); return t >= +h && t < +h + 3600_000; };
  const cell = (h: Date) => [...obs].reverse().find((o) => inHour(o.observed_at, h));
  const F = (fl ?? []) as { at: string; direction: string; kind: string; volume_ml: number }[];
  const hourIn = (h: Date) => obs.filter((o) => inHour(o.observed_at, h)).reduce((s, o) => s + (o.intake_ml ?? 0), 0) + F.filter((f) => f.direction === "entree" && inHour(f.at, h)).reduce((s, f) => s + f.volume_ml, 0);
  const hourOut = (h: Date) => obs.filter((o) => inHour(o.observed_at, h)).reduce((s, o) => s + (o.output_ml ?? 0) + (o.urine_ml ?? 0), 0) + F.filter((f) => f.direction === "sortie" && inHour(f.at, h)).reduce((s, f) => s + f.volume_ml, 0);
  let cum = 0;
  const cumul = hours.map((h) => (cum += hourIn(h) - hourOut(h)));
  const byKind = new Map<string, { in: number; out: number }>();
  const add = (k: string, dir: "in" | "out", v: number) => { const x = byKind.get(k) ?? { in: 0, out: 0 }; x[dir] += v; byKind.set(k, x); };
  for (const o of obs) { if (o.intake_ml) add("Surveillance (entrées)", "in", o.intake_ml); if (o.output_ml) add("Surveillance (sorties)", "out", o.output_ml); if (o.urine_ml) add("Diurèse", "out", o.urine_ml); }
  for (const f of F) add(KIND[f.kind] ?? f.kind, f.direction === "entree" ? "in" : "out", f.volume_ml);
  const tin = [...byKind.values()].reduce((s, x) => s + x.in, 0), tout = [...byKind.values()].reduce((s, x) => s + x.out, 0);
  const p = a.patient as unknown as { first_name: string; last_name: string; file_number: string } | null;
  const th = "border border-line px-1.5 py-1 text-center text-xs";
  return (
    <>
      <PageHeader title="Pancarte horaire (24 h)" subtitle={`${p ? `${fullName(p)} · ${p.file_number}` : ""}`} actions={<><PrintButton label="Imprimer" /><Link className="text-sm text-primary" href={`/admissions/${id}/reanimation`}>Réanimation</Link></>} />
      <Card title={`Bilan des 24 h : entrées ${tin} ml · sorties ${tout} ml · bilan ${tin - tout > 0 ? "+" : ""}${tin - tout} ml`}>
        <ul className="grid gap-1 text-sm sm:grid-cols-2" data-bilan-detail>{[...byKind].map(([k, v]) => <li key={k}>{k} : {v.in ? `+${v.in}` : ""}{v.in && v.out ? " / " : ""}{v.out ? `−${v.out}` : ""} ml</li>)}</ul>
      </Card>
      <div className="mt-4 overflow-x-auto" data-pancarte>
        <table className="border-collapse text-sm" data-no-stack>
          <thead><tr><th className={`${th} sticky left-0 bg-surface text-left`}>Heure</th>{hours.map((h) => <th key={+h} className={th}>{String(h.getUTCHours()).padStart(2, "0")} h</th>)}</tr></thead>
          <tbody>
            {ROWS.map(([l, f]) => <tr key={l}><th className={`${th} sticky left-0 bg-surface text-left`}>{l}</th>{hours.map((h) => { const o = cell(h); const v = o ? f(o) : null; return <td key={+h} className={th}>{v ?? ""}</td>; })}</tr>)}
            <tr><th className={`${th} sticky left-0 bg-surface text-left`}>Entrées (ml)</th>{hours.map((h) => <td key={+h} className={th}>{hourIn(h) || ""}</td>)}</tr>
            <tr><th className={`${th} sticky left-0 bg-surface text-left`}>Sorties (ml)</th>{hours.map((h) => <td key={+h} className={th}>{hourOut(h) || ""}</td>)}</tr>
            <tr data-cumul><th className={`${th} sticky left-0 bg-surface text-left`}>Bilan cumulé</th>{cumul.map((c, i) => <td key={i} className={`${th} font-semibold`}>{c > 0 ? "+" : ""}{c}</td>)}</tr>
          </tbody>
        </table>
      </div>
    </>
  );
}
