import Link from "next/link";
import { Badge, Card, LinkButton, Notice, PageHeader, Stat, Table, Td } from "@/components/ui";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr, fcfa, todayISO } from "@/lib/format";
import { CRITICALITY, EQ_STATUS, WO_KIND, WO_PRIORITY, WO_STATUS } from "@/lib/labels";
import { MaintenanceNav } from "./nav";

export const metadata = { title: "Maintenance" };
const OPEN = ["ouvert", "pris_en_charge", "attente_piece"];
const PRIO: Record<string, number> = { urgente: 0, haute: 1, normale: 2, basse: 3 };

type WO = { id: string; number: string; kind: string; priority: string; title: string; status: string; reported_at: string; finished_at: string | null; due_on: string | null; equipment_down: boolean;
  labor_hours: number | null; external_cost: number; parts_cost: number; equipment: { id: string; name: string; location: string | null; criticality: number } | null };

export default async function Page() {
  const staff = await getStaff();
  const supabase = await createClient();
  const tech = can(staff, ["admin", "technique", "direction"]);
  if (!tech) {
    // personnel des services : ses signalements
    const { data } = await supabase.from("work_orders").select("id, number, title, status, reported_at, equipment:equipment(name)").eq("reported_by", staff.id).order("reported_at", { ascending: false }).limit(50);
    return (
      <>
        <PageHeader title="Maintenance" subtitle="Signalez une panne : l'équipe technique est prévenue immédiatement" actions={<LinkButton href="/maintenance/signaler">Signaler une panne</LinkButton>} />
        <h2 className="mb-3 text-lg font-bold">Mes signalements</h2>
        <Table head={["N°", "Équipement", "Problème", "Signalé le", "Statut"]} empty="Aucun signalement.">
          {((data ?? []) as unknown as { id: string; number: string; title: string; status: string; reported_at: string; equipment: { name: string } | null }[]).map((w) => (
            <tr key={w.id}>
              <Td><Link className="font-semibold text-primary" href={`/maintenance/ot/${w.id}`}>{w.number}</Link></Td>
              <Td>{w.equipment?.name ?? "—"}</Td><Td>{w.title}</Td><Td>{dateTimeFr(w.reported_at)}</Td>
              <Td><Badge tone={WO_STATUS[w.status]?.tone}>{WO_STATUS[w.status]?.label}</Badge></Td>
            </tr>
          ))}
        </Table>
      </>
    );
  }

  // les préventifs arrivant à échéance deviennent des ordres de travail
  if (can(staff, ["admin", "technique"])) await supabase.rpc("generate_preventive_orders");
  const since = new Date(Date.now() - 90 * 86_400_000).toISOString();
  const in60 = new Date(Date.now() + 60 * 86_400_000).toISOString().slice(0, 10);
  const [{ data: open }, { data: done }, { data: eqs }, { data: contracts }, { data: parts }] = await Promise.all([
    supabase.from("work_orders").select("id, number, kind, priority, title, status, reported_at, finished_at, due_on, equipment_down, labor_hours, external_cost, parts_cost, equipment:equipment(id, name, location, criticality)").in("status", OPEN).limit(300),
    supabase.from("work_orders").select("id, number, kind, priority, title, status, reported_at, finished_at, due_on, equipment_down, labor_hours, external_cost, parts_cost, equipment:equipment(id, name, location, criticality)").in("status", ["termine", "cloture"]).gte("finished_at", since).limit(1000),
    supabase.from("equipment").select("id, name, status, criticality, location, status_since, warranty_until").neq("status", "reforme"),
    supabase.from("maintenance_contracts").select("id, provider, kind, ends_on").gte("ends_on", todayISO()).lte("ends_on", in60).order("ends_on"),
    supabase.from("spare_parts").select("id, name, quantity, min_quantity"),
  ]);
  const openList = ((open ?? []) as unknown as WO[]).sort((a, b) => PRIO[a.priority] - PRIO[b.priority] || a.reported_at.localeCompare(b.reported_at));
  const doneList = (done ?? []) as unknown as WO[];
  const all = eqs ?? [];
  const down = all.filter((e) => ["en_panne", "en_maintenance", "hors_service"].includes(e.status));
  const vitalDown = down.filter((e) => e.criticality === 1);
  const corr = doneList.filter((w) => w.kind === "corrective" && w.finished_at);
  const mttrH = corr.length ? corr.reduce((s, w) => s + (new Date(w.finished_at!).getTime() - new Date(w.reported_at).getTime()), 0) / corr.length / 3_600_000 : null;
  const prev = doneList.filter((w) => w.kind !== "corrective" && w.due_on);
  const onTime = prev.length ? Math.round((100 * prev.filter((w) => w.finished_at!.slice(0, 10) <= w.due_on!).length) / prev.length) : null;
  const overdue = openList.filter((w) => w.kind !== "corrective" && w.due_on && w.due_on < todayISO()).length;
  const cost = doneList.reduce((s, w) => s + (w.external_cost ?? 0) + (w.parts_cost ?? 0), 0);
  const lowParts = (parts ?? []).filter((p) => p.quantity <= p.min_quantity);
  const availability = all.length ? Math.round((1000 * (all.length - down.length)) / all.length) / 10 : 100;

  return (
    <>
      <PageHeader title="Maintenance et équipements" subtitle="Pannes, maintenance préventive, contrats et disponibilité du parc"
        actions={<LinkButton href="/maintenance/signaler">Signaler une panne</LinkButton>} />
      <MaintenanceNav current="/maintenance" />
      {vitalDown.length > 0 && <Notice tone="danger"><b>Équipement vital indisponible :</b> {vitalDown.map((e) => `${e.name}${e.location ? ` (${e.location})` : ""}`).join(" · ")}</Notice>}
      <div className="my-6 grid gap-4 sm:grid-cols-3 lg:grid-cols-6" data-kpis>
        <Stat label="Parc disponible" value={`${availability} %`} hint={`${all.length - down.length} / ${all.length} équipements`} />
        <Stat label="Ordres ouverts" value={openList.length} hint={`${openList.filter((w) => w.priority === "urgente").length} urgent(s)`} />
        <Stat label="Délai moyen de réparation" value={mttrH === null ? "—" : mttrH < 48 ? `${mttrH.toFixed(1)} h` : `${(mttrH / 24).toFixed(1)} j`} hint="pannes terminées, 90 jours" />
        <Stat label="Préventif à l'heure" value={onTime === null ? "—" : `${onTime} %`} hint={`${overdue} en retard`} />
        <Stat label="Coût de maintenance" value={fcfa(cost)} hint="pièces et prestataires, 90 jours" />
        <Stat label="Pièces sous le seuil" value={lowParts.length} />
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <h2 className="mb-3 text-lg font-bold">Ordres de travail en cours</h2>
          <Table head={["N°", "Équipement", "Intervention", "Priorité", "Statut", "Depuis"]} empty="Aucun ordre de travail en cours.">
            {openList.map((w) => (
              <tr key={w.id} data-wo={w.number}>
                <Td><Link className="font-semibold text-primary" href={`/maintenance/ot/${w.id}`}>{w.number}</Link><div className="text-xs text-muted">{WO_KIND[w.kind]}</div></Td>
                <Td>{w.equipment ? <Link className="text-primary" href={`/maintenance/equipements/${w.equipment.id}`}>{w.equipment.name}</Link> : "—"}{w.equipment?.criticality === 1 && <> <Badge tone="danger">Vital</Badge></>}<div className="text-xs text-muted">{w.equipment?.location}</div></Td>
                <Td>{w.title}{w.equipment_down && <div className="text-xs text-danger">Équipement arrêté</div>}</Td>
                <Td><Badge tone={WO_PRIORITY[w.priority]?.tone}>{WO_PRIORITY[w.priority]?.label}</Badge></Td>
                <Td><Badge tone={WO_STATUS[w.status]?.tone}>{WO_STATUS[w.status]?.label}</Badge></Td>
                <Td className="text-muted">{w.due_on ? `échéance ${dateFr(w.due_on)}` : dateTimeFr(w.reported_at)}</Td>
              </tr>
            ))}
          </Table>
        </div>
        <div className="flex flex-col gap-6">
          <Card title="Équipements indisponibles">
            {down.length === 0 ? <p className="text-sm text-muted">Tout le parc est en service.</p> : (
              <ul className="flex flex-col gap-2 text-sm">{down.map((e) => (
                <li key={e.id} className="flex justify-between gap-2"><Link className="text-primary" href={`/maintenance/equipements/${e.id}`}>{e.name}</Link><span className="flex gap-1">{e.criticality === 1 && <Badge tone="danger">{CRITICALITY[1]}</Badge>}<Badge tone={EQ_STATUS[e.status]?.tone}>{EQ_STATUS[e.status]?.label}</Badge></span></li>
              ))}</ul>
            )}
          </Card>
          <Card title="Contrats à renouveler (60 jours)">
            {(contracts ?? []).length === 0 ? <p className="text-sm text-muted">Aucun contrat n&apos;arrive à échéance.</p> : (
              <ul className="flex flex-col gap-1 text-sm">{(contracts ?? []).map((c) => <li key={c.id}><b>{c.provider}</b> · fin le {dateFr(c.ends_on)}</li>)}</ul>
            )}
          </Card>
          {lowParts.length > 0 && (
            <Card title="Pièces à commander">
              <ul className="flex flex-col gap-1 text-sm">{lowParts.map((p) => <li key={p.id}>{p.name} : <b>{p.quantity}</b> (seuil {p.min_quantity})</li>)}</ul>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
