import Link from "next/link";
import { Badge, Field, Input, LinkButton, Notice, PageHeader, Select, Stat, Table, Td } from "@/components/ui";
import { AutoRefresh } from "@/components/auto-refresh";
import { can, requireRole } from "@/lib/session";
import { CLINICAL } from "@/lib/types";
import { dateTimeFr } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

import { saveAlertThresholds } from "./actions";

export const metadata = { title: "Suivi des alertes UHCD" };
export const dynamic = "force-dynamic";

const STATES = { attente: "En attente", escaladee: "Escaladées", cloturee: "Clôturées" } as const;
const KINDS = { retard: "Examen en retard", critique: "Résultat critique" } as const;
type State = keyof typeof STATES;
type Kind = keyof typeof KINDS;
type Alert = { id: string; kind: Kind; state: State; label: string; file_number: string; created_at: string;
  escalated_at: string | null; handled_at: string | null; closed_at: string | null;
  exam_id: string; observation_id: string; delay_seconds: number | null; overdue: boolean; threshold_minutes: number };
type Dashboard = { pending: number; escalated: number; closed: number; median_handle_seconds: number | null; p90_handle_seconds: number | null; overdue: number; alerts: Alert[] };

function duration(seconds: number | null) {
  if (seconds === null) return "—";
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.floor(seconds / 60);
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

export default async function Page({ searchParams }: { searchParams: Promise<Record<string,string>> }) {
  const staff = await requireRole(CLINICAL);
  const params = await searchParams;
  const state = params.etat && Object.hasOwn(STATES,params.etat) ? params.etat as State : null;
  const kind = params.type && Object.hasOwn(KINDS,params.type) ? params.type as Kind : null;
  const overdue = params.delai === "hors-delai";
  const today = new Date().toISOString().slice(0, 10);
  const monthStart = new Date(Date.now() - 29 * 86_400_000).toISOString().slice(0, 10);
  const supabase = await createClient();
  const [{ data, error }, settings] = await Promise.all([
    supabase.rpc("uhcd_exam_alert_dashboard", { p_state: state, p_kind: kind, p_overdue: overdue, p_from: null, p_to: null }),
    supabase.from("uhcd_alert_thresholds").select("delay_minutes,critical_minutes").eq("clinic_id",staff.clinic_id).maybeSingle(),
  ]);
  const { delay_minutes, critical_minutes } = settings.data ?? { delay_minutes: 15, critical_minutes: 15 };
  const board = data as Dashboard | null;
  const href = (nextState: State | null, nextKind: Kind | null, nextOverdue = overdue) => {
    const query = new URLSearchParams();
    if (nextState) query.set("etat",nextState);
    if (nextKind) query.set("type",nextKind);
    if (nextOverdue) query.set("delai", "hors-delai");
    return `/urgences/uhcd/alertes${query.size ? "?" + query : ""}`;
  };
  const filterStyle = (active: boolean) => `rounded-full border px-3 py-1 ${active ? "border-primary bg-primary-soft font-semibold text-primary" : "border-line"}`;

  return <>
    <AutoRefresh seconds={30} />
    <PageHeader title="Suivi des alertes UHCD" subtitle="Alertes d’examen, escalades et délais de prise en charge."
      actions={<LinkButton variant="secondary" href="/urgences/uhcd">Retour à l’UHCD</LinkButton>} />
    {params.reglage === "ok" && <Notice tone="ok">Seuils enregistrés.</Notice>}
    {params.reglage === "erreur" && <Notice tone="danger">Enregistrement impossible. Saisissez deux valeurs entières entre 1 et 1 440 minutes.</Notice>}
    {settings.error ? <Notice tone="danger">Les seuils en vigueur sont indisponibles.</Notice> :
      <details className="mb-4 rounded-lg border border-line p-3" open={params.reglage ? true : undefined}>
        <summary className="cursor-pointer font-semibold">Seuils de prise en charge</summary>
        <p className="my-2 text-sm text-muted">Le seuil s’applique à partir de l’escalade. Les nouveaux réglages s’appliquent aux prochaines escalades.</p>
        {can(staff,["admin"]) ? <form action={saveAlertThresholds} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 lg:items-end">
          <Field label="Examen en retard (minutes)"><Input type="number" name="delay_minutes" min={1} max={1440} required defaultValue={delay_minutes} /></Field>
          <Field label="Résultat critique (minutes)"><Input type="number" name="critical_minutes" min={1} max={1440} required defaultValue={critical_minutes} /></Field>
          <button className="rounded-lg border border-primary px-4 py-2 font-semibold text-primary" type="submit">Enregistrer les seuils</button>
        </form> : <p className="text-sm">Examen en retard · {delay_minutes} min<br />Résultat critique · {critical_minutes} min</p>}
      </details>}
    {error || !board ? <Notice tone="danger">Tableau de bord indisponible.</Notice> : <>
      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3" data-uhcd-alert-kpis>
        <Stat label="En attente" value={board.pending} hint="Sans accusé et sans escalade" />
        <Stat label="Escaladées" value={board.escalated} hint="Clôture en attente" />
        <Stat label="Clôturées" value={board.closed} hint="Sur les 30 derniers jours" />
        <Stat label="Délai médian de prise en charge" value={duration(board.median_handle_seconds)} hint="De l’escalade à la prise en charge · 30 jours" />
        <Stat label="90ᵉ percentile de prise en charge" value={duration(board.p90_handle_seconds)} hint="De l’escalade à la prise en charge · 30 jours" />
        <Stat label="Alertes hors délai" value={board.overdue} hint="Escalades sans prise en charge au-delà de leur seuil" />
      </div>
      <div className="mb-4 space-y-2 text-sm">
        <nav className="flex flex-wrap gap-2" aria-label="Filtrer par état">
          <Link className={filterStyle(!state)} aria-current={!state ? "page" : undefined} href={href(null,kind)}>Tous les états</Link>
          {(Object.entries(STATES) as [State,string][]).map(([key, label]) =>
            <Link key={key} className={filterStyle(state===key)} aria-current={state===key ? "page" : undefined} href={href(key,kind)}>{label}</Link>)}
        </nav>
        <nav className="flex flex-wrap gap-2" aria-label="Filtrer par type d’alerte">
          <Link className={filterStyle(!kind)} aria-current={!kind ? "page" : undefined} href={href(state,null)}>Tous les types</Link>
          {(Object.entries(KINDS) as [Kind,string][]).map(([key, label]) =>
            <Link key={key} className={filterStyle(kind===key)} aria-current={kind===key ? "page" : undefined} href={href(state,key)}>{label}</Link>)}
        </nav>
        <nav className="flex flex-wrap gap-2" aria-label="Filtrer par délai">
          <Link className={filterStyle(!overdue)} aria-current={!overdue ? "page" : undefined} href={href(state,kind,false)}>Tous les délais</Link>
          <Link className={filterStyle(overdue)} aria-current={overdue ? "page" : undefined} href={href(null,kind,true)}>Hors délai en cours</Link>
        </nav>
      </div>
      <form action="/urgences/uhcd/alertes/export" method="get" className="mb-4 rounded-lg border border-line p-3">
        <h2 className="mb-2 font-semibold">Exporter les alertes</h2>
        <p className="mb-3 text-sm text-muted">Période de déclenchement, dates incluses en UTC · 366 jours maximum.</p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:items-end">
          <Field label="Du"><Input type="date" name="du" required defaultValue={monthStart} /></Field>
          <Field label="Au"><Input type="date" name="au" required defaultValue={today} /></Field>
          <Field label="Type d’alerte"><Select name="type" defaultValue={kind ?? ""}>
            <option value="">Tous les types</option>
            {Object.entries(KINDS).map(([key,label]) => <option key={key} value={key}>{label}</option>)}
          </Select></Field>
          <button className="rounded-lg border border-primary px-4 py-2 font-semibold text-primary" type="submit">Exporter en CSV</button>
        </div>
      </form>
      <Table head={["Examen", "Alerte", "État", "Déclenchement", "Prise en charge", "Délai", "Clôture"]} empty="Aucune alerte pour ces filtres.">
        {board.alerts.map(alert => <tr key={alert.id} data-uhcd-dashboard-alert={alert.id} data-state={alert.state} data-threshold={alert.escalated_at ? alert.threshold_minutes : undefined} data-overdue={alert.overdue ? "true" : undefined}>
          <Td><Link className="break-words font-semibold text-primary" href={`/urgences/uhcd?examen=${alert.exam_id}#observation-${alert.observation_id}`}>{alert.label}</Link>
            <div className="text-xs text-muted">{alert.file_number}</div></Td>
          <Td>{KINDS[alert.kind]}</Td>
          <Td><Badge tone={alert.state==="cloturee" ? "ok" : alert.state==="escaladee" ? "danger" : "warn"}>
            {alert.state==="cloturee" ? "Clôturée" : alert.state==="escaladee" ? "Escaladée" : "En attente"}
          </Badge></Td>
          <Td>{dateTimeFr(alert.created_at)}</Td>
          <Td>{alert.handled_at ? dateTimeFr(alert.handled_at) : "—"}</Td>
          <Td>{duration(alert.delay_seconds)}{alert.delay_seconds !== null && !alert.handled_at && <span className="text-xs text-muted"> en cours</span>}
            {alert.escalated_at && <div className="text-xs text-muted">Seuil · {alert.threshold_minutes} min</div>}
            {alert.overdue && <div><Badge tone="danger">Hors délai</Badge></div>}</Td>
          <Td>{alert.closed_at ? dateTimeFr(alert.closed_at) : "—"}</Td>
        </tr>)}
      </Table>
      {board.alerts.length === 100 && <p className="mt-2 text-sm text-muted">100 alertes affichées. Utilisez les filtres pour affiner la liste.</p>}
    </>}
  </>;
}
