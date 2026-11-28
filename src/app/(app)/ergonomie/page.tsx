import Link from "next/link";
import { Badge, Card, Notice, PageHeader, Stat, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { UX_TASKS } from "@/lib/ux-tasks";
import { setUxMeasure } from "./actions";

export const metadata = { title: "Mesure de l'ergonomie" };

type Row = { task: string; style: string; n: number; median_ms: number; p90_ms: number; median_clicks: number };
type Sus = { style: string; n: number; mean: number };
type Report = { days: number; measure: boolean; tasks: Row[]; sus: Sus[];
  alerts: { info: number; warn: number; critical: number; critical_ack: number; critical_ack_24h: number; median_ack_min: number | null };
  access: { out_of_scope: number; break_glass: number; break_glass_reviewed: number } };

const STYLE: Record<string, string> = { gravity: "Gravity", expanse: "Expanse", epic: "Epic", tous: "Tous styles", "—": "Non précisé" };
const sec = (ms: number) => `${(ms / 1000).toFixed(ms < 10_000 ? 1 : 0).replace(".", ",")} s`;

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "direction", "qualite"]);
  const sp = await searchParams;
  const days = [7, 30, 90].includes(Number(sp.jours)) ? Number(sp.jours) : 30;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("ux_report", { p_days: days });
  const r = data as Report | null;
  const a = r?.alerts;
  const pct = a && a.critical ? Math.round((100 * a.critical_ack_24h) / a.critical) : null;
  const susAll = r?.sus.find((s) => s.style === "tous");
  return (
    <div>
      <PageHeader title="Mesure de l'ergonomie" subtitle="Temps et clics des tâches clés, mesurés pendant le travail réel ; satisfaction des agents ; alertes et accès. Chiffres anonymes et agrégés."
        actions={<div className="flex gap-1">{[7, 30, 90].map((d) => <Link key={d} href={`/ergonomie?jours=${d}`} className={`rounded-lg border px-3 py-2 text-sm ${d === days ? "border-primary bg-primary-soft font-semibold text-primary" : "border-line"}`}>{d} jours</Link>)}<Link href="/ergonomie/avis" className="rounded-lg border border-line px-3 py-2 text-sm">Donner mon avis</Link></div>} />
      {error && <Notice tone="danger">{error.message}</Notice>}
      {sp.ok && <Notice tone="ok">Réglage enregistré.</Notice>}
      {r && !r.measure && <Notice tone="warn">La mesure des tâches est désactivée pour cet établissement : les temps ne sont plus enregistrés.</Notice>}
      {r && (
        <>
          <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Score de satisfaction (SUS)" value={susAll ? `${susAll.mean} / 100` : "—"} hint={susAll ? `${susAll.n} réponse(s) · cible : 80` : "aucune réponse sur la période"} />
            <Stat label="Alertes critiques prises en charge en 24 h" value={pct === null ? "—" : `${pct} %`} hint={a ? `${a.critical_ack_24h} sur ${a.critical} · cible : 80 %${a.median_ack_min !== null ? ` · délai médian ${String(a.median_ack_min).replace(".", ",")} min` : ""}` : undefined} />
            <Stat label="Alertes émises" value={a ? a.info + a.warn + a.critical : 0} hint={a ? `${a.info} information · ${a.warn} attention · ${a.critical} critique` : undefined} />
            <Stat label="Accès hors service" value={r.access.out_of_scope} hint={`${r.access.break_glass} bris de glace, ${r.access.break_glass_reviewed} revu(s) · cible : 0 hors bris de glace`} />
          </div>

          <Card title="Tâches clés" className="mb-6">
            <p className="mb-3 text-sm text-muted">Médiane et 90ᵉ centile du temps, de l&apos;ouverture de l&apos;écran de départ à la confirmation ; clics comptés entre les deux. Comparaison par style d&apos;interface.</p>
            <Table head={["Tâche", "Style", "Mesures", "Temps médian", "90 % en moins de", "Clics (médiane)", "Cible"]} empty="Aucune mesure sur la période.">
              {UX_TASKS.flatMap((t) => r.tasks.filter((x) => x.task === t.key).sort((x, y) => (x.style === "tous" ? -1 : y.style === "tous" ? 1 : x.style.localeCompare(y.style))).map((x) => {
                const ok = x.median_ms <= t.targetMs && (t.targetClicks === undefined || x.median_clicks <= t.targetClicks);
                return (
                  <tr key={t.key + x.style} className={x.style === "tous" ? "bg-bg font-semibold" : ""} data-ux-row={`${t.key}:${x.style}`}>
                    <Td>{x.style === "tous" ? t.label : ""}</Td>
                    <Td>{STYLE[x.style] ?? x.style}</Td>
                    <Td className="tabular-nums">{x.n}</Td>
                    <Td className="tabular-nums">{sec(x.median_ms)}</Td>
                    <Td className="tabular-nums">{sec(x.p90_ms)}</Td>
                    <Td className="tabular-nums">{String(x.median_clicks).replace(".", ",")}</Td>
                    <Td>{x.style === "tous" ? <Badge tone={ok ? "ok" : "warn"}>{`< ${t.targetMs / 1000} s${t.targetClicks ? `, ${t.targetClicks} clics` : ""}`}</Badge> : ""}</Td>
                  </tr>);
              }))}
            </Table>
            <p className="mt-3 text-xs text-muted">Les cibles reprennent la proposition de refonte ; elles sont à confirmer après la première mesure de référence avec les services pilotes.</p>
          </Card>

          <Card title="Satisfaction par style d'interface" className="mb-6">
            <Table head={["Style", "Réponses", "Score SUS moyen"]} empty="Aucune réponse. Invitez les agents des services pilotes à répondre au questionnaire.">
              {r.sus.filter((s) => s.style !== "tous").map((s) => <tr key={s.style} data-sus-row={s.style}><Td>{STYLE[s.style] ?? s.style}</Td><Td className="tabular-nums">{s.n}</Td><Td className="tabular-nums">{String(s.mean).replace(".", ",")}</Td></tr>)}
            </Table>
            <p className="mt-3 text-xs text-muted">Repère courant : un score SUS de 68 correspond à la moyenne des logiciels évalués ; au-delà de 80, l&apos;utilisabilité est jugée bonne.</p>
          </Card>

          {staff.role === "admin" && (
            <Card title="Réglage">
              <form action={setUxMeasure.bind(null, !r.measure)} className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-ink-2">Mesure des tâches : <b>{r.measure ? "activée" : "désactivée"}</b>. Seuls le rôle, l&apos;espace, le style et la densité accompagnent chaque mesure, jamais le nom de l&apos;agent.</p>
                <Submit variant="secondary">{r.measure ? "Désactiver la mesure" : "Activer la mesure"}</Submit>
              </form>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
