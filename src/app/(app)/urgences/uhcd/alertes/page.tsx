import Link from "next/link";
import { Badge, LinkButton, Notice, PageHeader, Stat, Table, Td } from "@/components/ui";
import { AutoRefresh } from "@/components/auto-refresh";
import { requireRole } from "@/lib/session";
import { CLINICAL } from "@/lib/types";
import { dateTimeFr } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Suivi des alertes UHCD" };
export const dynamic = "force-dynamic";

const STATES = { attente: "En attente", escaladee: "Escaladées", cloturee: "Clôturées" } as const;
const KINDS = { retard: "Examen en retard", critique: "Résultat critique" } as const;
type State = keyof typeof STATES;
type Kind = keyof typeof KINDS;
type Alert = { id: string; kind: Kind; state: State; label: string; file_number: string; created_at: string;
  escalated_at: string | null; handled_at: string | null; closed_at: string | null;
  exam_id: string; observation_id: string; delay_seconds: number | null };
type Dashboard = { pending: number; escalated: number; closed: number; median_handle_seconds: number | null; alerts: Alert[] };

function duration(seconds: number | null) {
  if (seconds === null) return "—";
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.floor(seconds / 60);
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

export default async function Page({ searchParams }: { searchParams: Promise<Record<string,string>> }) {
  await requireRole(CLINICAL);
  const params = await searchParams;
  const state = params.etat && Object.hasOwn(STATES,params.etat) ? params.etat as State : null;
  const kind = params.type && Object.hasOwn(KINDS,params.type) ? params.type as Kind : null;
  const { data, error } = await (await createClient()).rpc("uhcd_exam_alert_dashboard", { p_state: state, p_kind: kind });
  const board = data as Dashboard | null;
  const href = (nextState: State | null, nextKind: Kind | null) => {
    const query = new URLSearchParams();
    if (nextState) query.set("etat",nextState);
    if (nextKind) query.set("type",nextKind);
    return `/urgences/uhcd/alertes${query.size ? "?" + query : ""}`;
  };
  const filterStyle = (active: boolean) => `rounded-full border px-3 py-1 ${active ? "border-primary bg-primary-soft font-semibold text-primary" : "border-line"}`;

  return <>
    <AutoRefresh seconds={30} />
    <PageHeader title="Suivi des alertes UHCD" subtitle="Alertes d’examen, escalades et délais de prise en charge."
      actions={<LinkButton variant="secondary" href="/urgences/uhcd">Retour à l’UHCD</LinkButton>} />
    {error || !board ? <Notice tone="danger">Tableau de bord indisponible.</Notice> : <>
      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-uhcd-alert-kpis>
        <Stat label="En attente" value={board.pending} hint="Sans accusé et sans escalade" />
        <Stat label="Escaladées" value={board.escalated} hint="Clôture en attente" />
        <Stat label="Clôturées" value={board.closed} hint="Sur les 30 derniers jours" />
        <Stat label="Délai médian de prise en charge" value={duration(board.median_handle_seconds)} hint="De l’escalade à la prise en charge · 30 jours" />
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
      </div>
      <Table head={["Examen", "Alerte", "État", "Déclenchement", "Prise en charge", "Délai", "Clôture"]} empty="Aucune alerte pour ces filtres.">
        {board.alerts.map(alert => <tr key={alert.id} data-uhcd-dashboard-alert={alert.id} data-state={alert.state}>
          <Td><Link className="break-words font-semibold text-primary" href={`/urgences/uhcd?examen=${alert.exam_id}#observation-${alert.observation_id}`}>{alert.label}</Link>
            <div className="text-xs text-muted">{alert.file_number}</div></Td>
          <Td>{KINDS[alert.kind]}</Td>
          <Td><Badge tone={alert.state==="cloturee" ? "ok" : alert.state==="escaladee" ? "danger" : "warn"}>
            {alert.state==="cloturee" ? "Clôturée" : alert.state==="escaladee" ? "Escaladée" : "En attente"}
          </Badge></Td>
          <Td>{dateTimeFr(alert.created_at)}</Td>
          <Td>{alert.handled_at ? dateTimeFr(alert.handled_at) : "—"}</Td>
          <Td>{duration(alert.delay_seconds)}{alert.delay_seconds !== null && !alert.handled_at && <span className="text-xs text-muted"> en cours</span>}</Td>
          <Td>{alert.closed_at ? dateTimeFr(alert.closed_at) : "—"}</Td>
        </tr>)}
      </Table>
      {board.alerts.length === 100 && <p className="mt-2 text-sm text-muted">100 alertes affichées. Utilisez les filtres pour affiner la liste.</p>}
    </>}
  </>;
}
