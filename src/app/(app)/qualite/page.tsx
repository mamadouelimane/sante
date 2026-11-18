import Link from "next/link";
import { redirect } from "next/navigation";
import { Badge, Card, LinkButton, PageHeader, Stat, Table, Td } from "@/components/ui";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr } from "@/lib/format";
import { QUALITY_VIEW } from "@/lib/types";
import { CATEGORY, INC_STATUS, SEVERITY, type Indicators } from "@/lib/quality";
import { period } from "@/lib/accounting";
import { PeriodForm } from "../comptabilite/nav";
import { QualityNav } from "./nav";

export const metadata = { title: "Qualité et gestion des risques" };
const rate = (n: number, d: number) => (d > 0 ? (1000 * n / d).toFixed(2).replace(".", ",") : "—");

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await getStaff();
  if (!can(staff, QUALITY_VIEW)) redirect("/qualite/declarer");
  const sp = await searchParams;
  const { du, au } = period({ du: sp.du ?? new Date(Date.now() - 90 * 86_400_000).toISOString().slice(0, 10), au: sp.au });
  const supabase = await createClient();
  const [{ data: ind }, { data: todo }] = await Promise.all([
    supabase.rpc("quality_indicators", { p_from: du, p_to: au }),
    supabase.from("incidents").select("id, number, category, severity, occurred_at, status").in("status", ["declare", "en_analyse"]).order("severity", { ascending: false }).order("occurred_at").limit(20),
  ]);
  const I = (ind ?? { total: 0, graves: 0, par_categorie: {}, par_gravite: {}, journees: 0, ias: 0, bmr: 0, chutes: 0, evitables: 0, delai_analyse_jours: null, non_analyses: 0, actions_en_retard: 0 }) as Indicators;
  const cats = Object.entries(I.par_categorie).sort((a, b) => b[1] - a[1]);
  return (
    <>
      <PageHeader title="Qualité et gestion des risques" subtitle="Événements indésirables, infections associées aux soins, plan d'actions"
        actions={<><LinkButton prefetch={false} variant="secondary" href={`/qualite/export?du=${du}&au=${au}`}>Exporter (CSV)</LinkButton><LinkButton href="/qualite/declarer">Déclarer un événement</LinkButton></>} />
      <QualityNav current="/qualite" full />
      <PeriodForm du={du} au={au} />
      <div className="mb-4 grid gap-4 sm:grid-cols-4" data-kpis>
        <Stat label="Événements déclarés" value={I.total} hint={`dont ${I.graves} graves (gravité 4-5)`} />
        <Stat label="Infections associées aux soins" value={I.ias} hint={`${rate(I.ias, I.journees)} pour 1 000 journées · ${I.bmr} à BMR`} />
        <Stat label="Chutes" value={I.chutes} hint={`${rate(I.chutes, I.journees)} pour 1 000 journées`} />
        <Stat label="Journées d'hospitalisation" value={I.journees} />
      </div>
      <div className="mb-6 grid gap-4 sm:grid-cols-4">
        <Stat label="À analyser" value={I.non_analyses} />
        <Stat label="Délai moyen d'analyse" value={I.delai_analyse_jours === null ? "—" : `${String(I.delai_analyse_jours).replace(".", ",")} j`} />
        <Stat label="Jugés évitables" value={I.evitables} />
        <Stat label="Actions en retard" value={I.actions_en_retard} />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Répartition par type">
          {cats.length === 0 ? <p className="text-sm text-muted">Aucun événement sur la période.</p> : (
            <ul className="space-y-2 text-sm" data-categories>{cats.map(([k, n]) => (
              <li key={k}><div className="flex justify-between"><span>{CATEGORY[k]}</span><b>{n}</b></div>
                <div className="mt-1 h-2 rounded bg-bg"><div className="h-2 rounded bg-primary" style={{ width: `${(100 * n) / I.total}%` }} /></div></li>))}</ul>)}
          <div className="mt-4 flex flex-wrap gap-2 text-xs">{[1, 2, 3, 4, 5].map((g) => <Badge key={g} tone={SEVERITY[g].tone}>{SEVERITY[g].label} : {I.par_gravite[g] ?? 0}</Badge>)}</div>
        </Card>
        <div>
          <h2 className="mb-3 text-lg font-bold">À analyser en priorité</h2>
          <Table head={["N°", "Date", "Type", "Gravité", "État"]} empty="Rien en attente.">
            {(todo ?? []).map((e) => (
              <tr key={e.id}><Td><Link className="font-semibold text-primary" href={`/qualite/evenements/${e.id}`}>{e.number}</Link></Td><Td>{dateFr(e.occurred_at)}</Td>
                <Td className="text-sm">{CATEGORY[e.category]}</Td><Td><Badge tone={SEVERITY[e.severity].tone}>{e.severity}</Badge></Td><Td><Badge tone={INC_STATUS[e.status].tone}>{INC_STATUS[e.status].label}</Badge></Td></tr>))}
          </Table>
        </div>
      </div>
    </>
  );
}
