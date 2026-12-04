import Link from "next/link";
import { Badge, PageHeader, Stat, Table, Td } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { fcfa } from "@/lib/format";
import { CRITICALITY, EQ_CATEGORY } from "@/lib/labels";
import { type Kpi, hours, n } from "@/lib/maintenance-kpi";
import { MaintenanceNav } from "../nav";

export const metadata = { title: "Indicateurs de maintenance" };
const OPEN = ["ouvert", "pris_en_charge", "attente_piece"];

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "technique", "direction"]);
  const sp = await searchParams;
  const months = [3, 6, 12, 24].includes(Number(sp.mois)) ? Number(sp.mois) : 12;
  const from = new Date(Date.now() - months * 30.44 * 864e5).toISOString(), to = new Date().toISOString();
  const supabase = await createClient();
  const [{ data }, { data: open }] = await Promise.all([
    supabase.rpc("maintenance_kpis", { p_from: from, p_to: to }),
    supabase.from("work_orders").select("id, priority, reported_at, kind").in("status", OPEN),
  ]);
  const ks = (data ?? []) as Kpi[];
  const fails = ks.reduce((s, k) => s + n(k.failures), 0);
  const withMttr = ks.filter((k) => k.mttr_h !== null);
  const mttr = withMttr.length ? withMttr.reduce((s, k) => s + n(k.mttr_h) * n(k.failures), 0) / Math.max(1, withMttr.reduce((s, k) => s + n(k.failures), 0)) : null;
  const vital = ks.filter((k) => k.criticality === 1);
  const avail = (l: Kpi[]) => (l.length ? Math.round((10 * l.reduce((s, k) => s + n(k.availability), 0)) / l.length) / 10 : 100);
  const cost = ks.reduce((s, k) => s + n(k.cost), 0);
  const slaT = ks.reduce((s, k) => s + n(k.sla_total), 0), slaM = ks.reduce((s, k) => s + n(k.sla_met), 0);
  const backlog = (open ?? []) as { priority: string; reported_at: string; kind: string }[];
  const age = (d: string) => (Date.now() - Date.parse(d)) / 864e5;
  const cats = [...new Set(ks.map((k) => k.category))].map((c) => {
    const l = ks.filter((k) => k.category === c), f = l.reduce((s, k) => s + n(k.failures), 0), m = l.filter((k) => k.mttr_h !== null);
    return { c, count: l.length, f, mttr: m.length ? m.reduce((s, k) => s + n(k.mttr_h) * n(k.failures), 0) / Math.max(1, m.reduce((s, k) => s + n(k.failures), 0)) : null, avail: avail(l), cost: l.reduce((s, k) => s + n(k.cost), 0) };
  }).sort((a, b) => b.f - a.f);
  const top = [...ks].filter((k) => n(k.failures) > 0).sort((a, b) => n(b.failures) - n(a.failures) || n(b.downtime_h) - n(a.downtime_h)).slice(0, sp.tous ? 1000 : 10);
  return (
    <>
      <PageHeader title="Indicateurs de maintenance" subtitle={`Pannes, temps moyen de réparation (MTTR) et entre pannes (MTBF), disponibilité, coûts et respect des délais contractuels — ${months} derniers mois`} />
      <MaintenanceNav current="/maintenance/indicateurs" />
      <div className="mb-4 flex gap-1 text-sm print:hidden">{[3, 6, 12, 24].map((m) => <Link key={m} href={`/maintenance/indicateurs?mois=${m}`} className={`rounded-full px-3 py-1 font-semibold ${m === months ? "bg-primary text-white" : "bg-primary-soft text-primary"}`}>{m} mois</Link>)}</div>
      <div className="mb-6 grid gap-4 sm:grid-cols-3 xl:grid-cols-6" data-kpis>
        <Stat label="Disponibilité des équipements vitaux" value={`${avail(vital)} %`} hint={`${vital.length} équipement(s)`} />
        <Stat label="Disponibilité du parc" value={`${avail(ks)} %`} />
        <Stat label="Pannes" value={String(fails)} />
        <Stat label="Temps moyen de réparation" value={hours(mttr)} hint="signalement → remise en service" />
        <Stat label="Délais contractuels respectés" value={slaT ? `${Math.round((100 * slaM) / slaT)} %` : "—"} hint={`${slaM} / ${slaT} intervention(s) sous contrat`} />
        <Stat label="Coût de maintenance" value={fcfa(cost)} hint="pièces et prestataires" />
      </div>
      <div className="mb-6 rounded-[var(--radius-card)] border border-line bg-surface p-4 text-sm" data-backlog>
        <b>Ordres de travail en cours : {backlog.length}</b>
        <span className="ml-3 text-muted">moins de 7 j : {backlog.filter((w) => age(w.reported_at) < 7).length} · 7 à 30 j : {backlog.filter((w) => age(w.reported_at) >= 7 && age(w.reported_at) < 30).length} · plus de 30 j : {backlog.filter((w) => age(w.reported_at) >= 30).length} · urgents : {backlog.filter((w) => w.priority === "urgente").length}</span>
      </div>
      <h2 className="mb-2 text-base font-semibold">Par catégorie</h2>
      <Table head={["Catégorie", "Équipements", "Pannes", "MTTR", "Disponibilité", "Coût"]}>
        {cats.map((c) => <tr key={c.c} data-categorie={c.c}><Td>{EQ_CATEGORY[c.c] ?? c.c}</Td><Td>{c.count}</Td><Td>{c.f}</Td><Td>{hours(c.mttr)}</Td><Td>{c.avail} %</Td><Td className="tabular-nums">{fcfa(c.cost)}</Td></tr>)}
      </Table>
      <h2 className="mb-2 mt-6 text-base font-semibold">{sp.tous ? "Équipements en panne sur la période" : "Les dix équipements les plus en panne"} <Link className="ml-2 text-sm font-normal text-primary underline print:hidden" href={`/maintenance/indicateurs?mois=${months}${sp.tous ? "" : "&tous=1"}`}>{sp.tous ? "Les dix premiers" : "Voir tous"}</Link></h2>
      <Table head={["Équipement", "Criticité", "Pannes", "Immobilisation", "MTTR", "MTBF", "Disponibilité", "Délais contractuels", "Coût"]} empty="Aucune panne sur la période.">
        {top.map((k) => (
          <tr key={k.equipment_id} data-top={k.name}>
            <Td><Link className="font-semibold text-primary" href={`/maintenance/equipements/${k.equipment_id}`}>{k.name}</Link><div className="text-xs text-muted">{k.inventory_number} · {k.location}</div></Td>
            <Td><Badge tone={k.criticality === 1 ? "danger" : k.criticality === 2 ? "warn" : "neutral"}>{CRITICALITY[k.criticality]}</Badge></Td>
            <Td>{k.failures}</Td><Td>{hours(k.downtime_h)}</Td><Td>{hours(k.mttr_h)}</Td><Td>{hours(k.mtbf_h)}</Td><Td>{k.availability} %</Td>
            <Td>{k.sla_total ? `${k.sla_met} / ${k.sla_total}` : "—"}</Td><Td className="tabular-nums">{fcfa(k.cost)}</Td>
          </tr>))}
      </Table>
      <p className="mt-3 text-xs text-muted">MTTR : durée moyenne entre le signalement d&apos;une panne et la remise en service. MTBF : temps de fonctionnement moyen entre deux pannes. Délai contractuel : prise en charge dans le délai d&apos;intervention prévu au contrat de maintenance de l&apos;équipement.</p>
    </>
  );
}
