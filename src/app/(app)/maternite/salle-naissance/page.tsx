import Link from "next/link";
import { Badge, Notice, PageHeader } from "@/components/ui";
import { AutoRefresh } from "@/components/auto-refresh";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { fullName } from "@/lib/format";
import { LIQUOR, assess, type Obs } from "@/lib/partograph";

export const dynamic = "force-dynamic";
type R = { id: string; started_at: string; membranes_ruptured_at: string | null; pregnancy_id: string; tool: string | null;
  pregnancy: { gravida: number | null; para: number | null; previous_cs: number | null; patient: { first_name: string; last_name: string; file_number: string; birth_date: string | null } | null } | null;
  admission: { bed: { room: string | null; number: string | null } | null } | null };
const dur = (ms: number) => { const m = Math.max(0, Math.round(ms / 60_000)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`; };

/**
 * Salle de naissance en temps réel : chaque femme en travail avec ses alertes du partogramme (ligne d'action, rythme fœtal,
 * tension, fièvre, liquide…), ses surveillances en retard et la durée depuis la rupture des membranes, les plus graves en tête.
 */
export default async function Page() {
  await requireRole(["admin", "medecin", "infirmier"]);
  const supabase = await createClient();
  const { data: raw } = await supabase.from("labour_records").select("id, started_at, membranes_ruptured_at, pregnancy_id, tool, pregnancy:pregnancies(gravida, para, previous_cs, patient:patients(first_name, last_name, file_number, birth_date)), admission:admissions(bed:beds(room, number))")
    .eq("status", "en_cours").order("started_at");
  const recs = (raw ?? []) as unknown as R[];
  const { data: obsRaw } = recs.length ? await supabase.from("labour_obs").select("record_id, observed_at, fhr, liquor, moulding, cervix_cm, descent_fifths, contractions_10min, contraction_secs, oxytocin_drops, maternal_pulse, bp_sys, bp_dia, temp, urine_protein, urine_acetone").in("record_id", recs.map((r) => r.id)).order("observed_at") : { data: [] };
  const by = new Map<string, Obs[]>();
  for (const o of (obsRaw ?? []) as (Obs & { record_id: string })[]) by.set(o.record_id, [...(by.get(o.record_id) ?? []), o]);
  const rows = recs.map((r) => { const obs = by.get(r.id) ?? []; const a = assess(obs, r.membranes_ruptured_at); return { r, obs, ...a, score: a.alerts.filter((x) => x.level === "danger").length * 10 + a.alerts.length * 2 + a.due.length }; })
    .sort((x, y) => y.score - x.score);
  const now = Date.now();
  return (
    <>
      <AutoRefresh seconds={30} />
      <PageHeader title="Salle de naissance" subtitle={`${recs.length} femme(s) en travail · ${rows.filter((x) => x.alerts.some((a) => a.level === "danger")).length} en alerte grave · ${rows.filter((x) => x.due.length).length} avec une surveillance en retard`}
        actions={<Link className="text-sm text-primary" href="/maternite/postnatal">Suivi postnatal</Link>} />
      {!recs.length ? <Notice tone="info">Aucune femme en travail.</Notice> : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3" data-salle>
          {rows.map(({ r, obs, alerts, due }) => {
            const p = r.pregnancy?.patient, last = obs[obs.length - 1];
            const cervix = [...obs].reverse().find((o) => o.cervix_cm !== null);
            const liquor = [...obs].reverse().find((o) => o.liquor);
            const grave = alerts.some((a) => a.level === "danger");
            return (
              <article key={r.id} className={`rounded-[var(--radius-card)] border-2 bg-surface p-4 ${grave ? "border-danger" : alerts.length ? "border-warn" : "border-line"}`} data-travail={p?.file_number}>
                <header className="flex items-start justify-between gap-2">
                  <div><Link href={`/maternite/${r.pregnancy_id}/partogramme`} className="font-semibold">{p ? fullName(p) : "Patiente"}</Link>
                    <p className="text-xs text-muted">G{r.pregnancy?.gravida ?? "?"}P{r.pregnancy?.para ?? "?"}{(r.pregnancy?.previous_cs ?? 0) > 0 ? ` · utérus cicatriciel (${r.pregnancy!.previous_cs} césarienne${r.pregnancy!.previous_cs! > 1 ? "s" : ""})` : ""}{r.admission?.bed ? ` · lit ${[r.admission.bed.room, r.admission.bed.number].filter(Boolean).join("-")}` : ""}</p></div>
                  {grave ? <Badge tone="danger">alerte</Badge> : alerts.length ? <Badge tone="warn">à surveiller</Badge> : <Badge tone="ok">normal</Badge>}
                </header>
                <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
                  <dt className="text-muted">En travail depuis</dt><dd>{dur(now - +new Date(r.started_at))}</dd>
                  <dt className="text-muted">Dilatation</dt><dd>{cervix ? `${cervix.cervix_cm} cm` : "—"}</dd>
                  <dt className="text-muted">Membranes</dt><dd data-membranes>{r.membranes_ruptured_at ? `rompues depuis ${dur(now - +new Date(r.membranes_ruptured_at))}` : "intactes"}</dd>
                  <dt className="text-muted">Liquide</dt><dd>{liquor?.liquor ? LIQUOR[liquor.liquor] : "—"}</dd>
                  <dt className="text-muted">Dernière mesure</dt><dd>{last ? `il y a ${dur(now - +new Date(last.observed_at))}` : "aucune"}</dd>
                </dl>
                {alerts.length > 0 && <ul className="mt-2 flex flex-col gap-1 text-sm" data-alertes>{alerts.map((a, i) => <li key={i} className={a.level === "danger" ? "font-semibold text-danger" : "text-warn"}>{a.text}</li>)}</ul>}
                {due.length > 0 && <ul className="mt-2 text-xs text-ink-2" data-dues>{due.map((d, i) => <li key={i}>⏱ {d}</li>)}</ul>}
              </article>);
          })}
        </div>)}
    </>
  );
}
