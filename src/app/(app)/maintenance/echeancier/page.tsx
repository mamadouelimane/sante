import Link from "next/link";
import { Badge, Card, Notice, PageHeader, Stat } from "@/components/ui";
import { PrintButton } from "@/components/print-button";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, todayISO } from "@/lib/format";
import { MaintenanceNav } from "../nav";

import { Submit } from "@/components/submit";
import { generatePreventiveOrders } from "../actions";

export const dynamic = "force-dynamic";
type Pl = { id: string; label: string; kind: string; frequency_days: number; next_due_on: string | null; last_done_on: string | null; equipment: { id: string; name: string; inventory_number: string; criticality: number; location: string | null; status: string } | null };
type Wo = { plan_id: string | null; due_on: string | null; finished_at: string | null; status: string };
type Lg = { equipment_id: string; status: string; at: string };
const DOWN = new Set(["en_panne", "en_maintenance", "hors_service"]);
const addDays = (d: string, n: number) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const MONTH = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" });

/**
 * Échéancier de la maintenance préventive : visites en retard et à venir sur 90 jours (par mois, équipements vitaux d'abord),
 * respect des échéances sur 12 mois, disponibilité des équipements vitaux et importants sur 90 jours (historique des statuts).
 */
export default async function Page({ searchParams }: { searchParams: Promise<{ erreur?: string; crees?: string }> }) {
  const sp = await searchParams;
  const staff = await requireRole(["admin", "technique", "direction", "qualite"]);
  const supabase = await createClient();
  const today = todayISO(), h90 = addDays(today, 90), d90 = new Date(Date.now() - 90 * 86_400_000).toISOString(), y1 = addDays(today, -365);
  const [{ data: pl }, { data: wo }, { data: eq }] = await Promise.all([
    supabase.from("maintenance_plans").select("id, label, kind, frequency_days, next_due_on, last_done_on, equipment:equipment(id, name, inventory_number, criticality, location, status)").eq("active", true).lte("next_due_on", h90).order("next_due_on"),
    supabase.from("work_orders").select("plan_id, due_on, finished_at, status").not("plan_id", "is", null).gte("due_on", y1).lte("due_on", today),
    supabase.from("equipment").select("id, name, inventory_number, criticality, status, status_since").lte("criticality", 2).neq("status", "reforme").order("criticality"),
  ]);
  const P = ((pl ?? []) as unknown as Pl[]).filter((p) => p.equipment && p.equipment.status !== "reforme").sort((a, b) => (a.next_due_on ?? "").localeCompare(b.next_due_on ?? "") || (a.equipment!.criticality - b.equipment!.criticality));
  const late = P.filter((p) => p.next_due_on! < today), soon = P.filter((p) => p.next_due_on! >= today);
  const W = (wo ?? []) as Wo[];
  const done = W.filter((w) => ["termine", "cloture"].includes(w.status));
  const onTime = done.filter((w) => w.finished_at && w.due_on && w.finished_at.slice(0, 10) <= w.due_on).length;
  const E = eq ?? [];
  const { data: lg } = E.length ? await supabase.from("equipment_status_log").select("equipment_id, status, at").in("equipment_id", E.map((e) => e.id)).order("at") : { data: [] };
  const avail = (id: string, cur: string) => {
    const logs = ((lg ?? []) as Lg[]).filter((l) => l.equipment_id === id);
    const before = [...logs].reverse().find((l) => l.at <= d90);
    let state = before?.status ?? logs.find((l) => l.at > d90)?.status ?? cur, t = +new Date(d90), down = 0;
    for (const l of logs.filter((x) => x.at > d90)) { if (DOWN.has(state)) down += +new Date(l.at) - t; state = l.status; t = +new Date(l.at); }
    if (DOWN.has(state)) down += Date.now() - t;
    return Math.round(100 - (100 * down) / (Date.now() - +new Date(d90)));
  };
  const months = [...new Set(soon.map((p) => p.next_due_on!.slice(0, 7)))];
  const line = (p: Pl) => (
    <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5" data-visite={p.id}>
      <span><Link className="font-medium text-primary" href={`/maintenance/equipements/${p.equipment!.id}`}>{p.equipment!.name}</Link> <span className="text-muted">({p.equipment!.inventory_number}{p.equipment!.location ? ` · ${p.equipment!.location}` : ""})</span> · {p.label} · tous les {p.frequency_days} j</span>
      <span className="flex items-center gap-2">{p.equipment!.criticality === 1 && <Badge tone="danger">vital</Badge>}<span className={p.next_due_on! < today ? "font-semibold text-danger" : ""}>{dateFr(p.next_due_on!)}</span></span>
    </li>);
  return (
    <>
      <PageHeader title="Échéancier de maintenance préventive" subtitle="90 prochains jours" actions={<><PrintButton label="Imprimer" />{can(staff, ["admin","technique"]) && <form action={generatePreventiveOrders}><Submit>Générer les ordres à échéance</Submit></form>}</>} />
      <MaintenanceNav current="/maintenance/echeancier" />
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      {sp.crees !== undefined && <Notice tone="ok">{sp.crees} ordre(s) préventif(s) créé(s).</Notice>}
      <div className="mb-4 grid gap-3 sm:grid-cols-4" data-kpi>
        <Stat label="Visites en retard" value={late.length} />
        <Stat label="Visites dans les 90 jours" value={soon.length} />
        <Stat label="Préventifs faits à temps (12 mois)" value={done.length ? `${Math.round((100 * onTime) / done.length)} %` : "—"} hint={`${done.length} réalisé(s) sur ${W.length} prévu(s)`} />
        <Stat label="Équipements vitaux et importants suivis" value={E.length} />
      </div>
      {!P.length && <Notice tone="info">Aucune visite préventive programmée : définissez les plans de maintenance sur la fiche de chaque équipement.</Notice>}
      {late.length > 0 && <Card title={`En retard (${late.length})`} className="mb-4 border-danger"><ul className="divide-y divide-line text-sm" data-retard>{late.map(line)}</ul></Card>}
      {months.map((m) => (
        <Card key={m} title={MONTH.format(new Date(`${m}-01T00:00:00Z`)).replace(/^./, (c) => c.toUpperCase())} className="mb-4">
          <ul className="divide-y divide-line text-sm" data-mois={m}>{soon.filter((p) => p.next_due_on!.startsWith(m)).map(line)}</ul>
        </Card>))}
      <Card title="Disponibilité des équipements vitaux et importants (90 jours)">
        {!E.length ? <p className="text-sm text-muted">Aucun équipement de criticité 3 ou plus.</p> : (
          <ul className="grid gap-1 text-sm sm:grid-cols-2" data-disponibilite>{E.map((e) => { const a = avail(e.id, e.status);
            return <li key={e.id} data-equipement={e.inventory_number}>{e.name} ({e.inventory_number}) : <b className={a < 95 ? "text-danger" : a < 99 ? "text-warn" : "text-ok"}>{a} %</b>{DOWN.has(e.status) ? " · actuellement indisponible" : ""}</li>; })}</ul>)}
      </Card>
    </>
  );
}
