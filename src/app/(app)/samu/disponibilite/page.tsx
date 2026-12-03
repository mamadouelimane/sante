import Link from "next/link";
import { Badge, Card, Input, Notice, PageHeader } from "@/components/ui";
import { Submit } from "@/components/submit";
import { AutoRefresh } from "@/components/auto-refresh";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr } from "@/lib/format";
import { setAvailable } from "./actions";

export const dynamic = "force-dynamic";
const ST: Record<string, { l: string; t: "ok" | "warn" | "danger" }> = { disponible: { l: "Disponible", t: "ok" }, engagee: { l: "Engagée", t: "warn" }, indisponible: { l: "Indisponible", t: "danger" } };
const STEPS: [string, string, string][] = [["received_at", "regulated_at", "Décroché → régulé"], ["regulated_at", "dispatched_at", "Régulé → engagé"], ["dispatched_at", "on_scene_at", "Engagé → sur place"], ["on_scene_at", "transport_at", "Sur place → départ"], ["transport_at", "arrived_at", "Transport → arrivée"]];
type L = { ambulance_id: string; status: string; reason: string | null; started_at: string; ended_at: string | null };
type Ca = Record<string, string | null> & { priority: string | null; ambulance_id: string | null };
const med = (xs: number[]) => (xs.length ? [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] : null);
const fmt = (m: number | null) => (m === null ? "—" : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`);

/**
 * Disponibilité des ambulances : statut et depuis quand, motif d'indisponibilité, taux de disponibilité et interventions sur 7 jours ;
 * délais médians de chaque étape de la régulation sur 30 jours, par priorité.
 */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "medecin", "infirmier", "accueil", "direction", "technique"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const now = Date.now(), d7 = new Date(now - 7 * 86_400_000).toISOString(), d30 = new Date(now - 30 * 86_400_000).toISOString();
  const [{ data: ambs }, { data: log }, { data: calls }] = await Promise.all([
    supabase.from("ambulances").select("id, call_sign, kind, crew, status").eq("active", true).order("call_sign"),
    supabase.from("ambulance_status_log").select("ambulance_id, status, reason, started_at, ended_at").or(`ended_at.is.null,ended_at.gte.${d7}`).order("started_at"),
    supabase.from("emergency_calls").select("priority, ambulance_id, received_at, regulated_at, dispatched_at, on_scene_at, transport_at, arrived_at, closed_at").gte("received_at", d30),
  ]);
  const L = (log ?? []) as L[], Cs = (calls ?? []) as unknown as Ca[];
  const share = (amb: string) => {
    const per: Record<string, number> = {};
    for (const l of L.filter((x) => x.ambulance_id === amb)) { const a = Math.max(+new Date(l.started_at), +new Date(d7)), b = l.ended_at ? +new Date(l.ended_at) : now; if (b > a) per[l.status] = (per[l.status] ?? 0) + (b - a); }
    const tot = Object.values(per).reduce((s, x) => s + x, 0);
    return tot ? Math.round((100 * (per.disponible ?? 0)) / tot) : null;
  };
  const mins = (c: Ca, a: string, b: string) => (c[a] && c[b] ? Math.round((+new Date(c[b]!) - +new Date(c[a]!)) / 60_000) : null);
  const prios = ["P0", "P1", "P2", "P3"].filter((p) => Cs.some((c) => c.priority === p));
  const reg = can(staff, ["admin", "medecin", "infirmier", "direction"]);
  return (
    <>
      <AutoRefresh seconds={60} />
      <PageHeader title="Disponibilité des ambulances" subtitle={`${(ambs ?? []).filter((a) => a.status === "disponible").length} disponible(s) sur ${(ambs ?? []).length}`} actions={<Link className="text-sm text-primary" href="/samu">← Régulation</Link>} />
      {sp.ok && <Notice tone="ok">{sp.ok === "dispo" ? "Ambulance remise en service." : "Ambulance mise hors service."}</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3" data-flotte>
        {(ambs ?? []).map((a) => {
          const cur = [...L].reverse().find((l) => l.ambulance_id === a.id && !l.ended_at), pct = share(a.id);
          const mine = Cs.filter((c) => c.ambulance_id === a.id && c.dispatched_at && c.dispatched_at >= d7);
          const eng = med(mine.map((c) => mins(c, "dispatched_at", c.arrived_at ? "arrived_at" : "closed_at")).filter((x): x is number => x !== null));
          return (
            <Card key={a.id} title={a.call_sign} actions={<Badge tone={ST[a.status].t}>{ST[a.status].l}</Badge>}>
              <div className="text-sm" data-ambulance={a.call_sign}>
                <p className="text-muted">{a.kind === "medicalisee" ? "Médicalisée" : a.kind === "secours" ? "Secours" : "Transport"}{a.crew ? ` · ${a.crew}` : ""}</p>
                {cur && <p data-depuis>{ST[cur.status]?.l} depuis le {dateTimeFr(cur.started_at)}{cur.reason ? ` · ${cur.reason}` : ""}</p>}
                <p data-taux>Disponible {pct === null ? "—" : `${pct} %`} du temps sur 7 jours · {mine.length} intervention(s){eng !== null ? ` · durée médiane ${fmt(eng)}` : ""}</p>
                {reg && a.status === "disponible" && (
                  <form action={setAvailable.bind(null, a.id, false)} className="mt-2 flex gap-2" data-hors-service><Input name="reason" placeholder="Motif (panne, plein, désinfection…)" className="flex-1" /><Submit variant="ghost" className="px-2 py-1" pendingText="…">Mettre hors service</Submit></form>)}
                {reg && a.status === "indisponible" && <form action={setAvailable.bind(null, a.id, true)} className="mt-2"><Submit variant="secondary" className="px-2 py-1" pendingText="…">Remettre en service</Submit></form>}
              </div>
            </Card>);
        })}
      </div>
      <Card title="Délais médians de la régulation (30 jours)" className="mt-4">
        {!prios.length ? <p className="text-sm text-muted">Aucun appel sur la période.</p> : (
          <table className="w-full text-sm" data-delais>
            <thead><tr className="text-left text-xs text-muted"><th>Étape</th>{prios.map((p) => <th key={p}>{p}</th>)}</tr></thead>
            <tbody>{STEPS.map(([a, b, l]) => <tr key={l} className="border-t border-line"><td className="py-1">{l}</td>{prios.map((p) => <td key={p} data-delai={`${p}-${a}`}>{fmt(med(Cs.filter((c) => c.priority === p).map((c) => mins(c, a, b)).filter((x): x is number => x !== null)))}</td>)}</tr>)}</tbody>
          </table>)}
      </Card>
    </>
  );
}
