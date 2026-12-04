import Link from "next/link";
import { Badge, PageHeader, Stat, Table, Td } from "@/components/ui";
import { PrintButton } from "@/components/print-button";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { fcfa } from "@/lib/format";
import { CRITICALITY, EQ_CATEGORY, EQ_STATUS } from "@/lib/labels";
import { PRIORITY, type Kpi, n, renewalScore } from "@/lib/maintenance-kpi";
import { MaintenanceNav } from "../nav";

export const metadata = { title: "Plan de renouvellement" };

export default async function Page() {
  await requireRole(["admin", "technique", "direction"]);
  const supabase = await createClient();
  const now = new Date().toISOString();
  const [{ data: all }, { data: y }] = await Promise.all([
    supabase.rpc("maintenance_kpis", { p_from: "2000-01-01T00:00:00Z", p_to: now }),
    supabase.rpc("maintenance_kpis", { p_from: new Date(Date.now() - 365 * 864e5).toISOString(), p_to: now }),
  ]);
  const year = new Map(((y ?? []) as Kpi[]).map((k) => [k.equipment_id, k]));
  const rows = ((all ?? []) as Kpi[]).map((k) => ({ k, ...renewalScore(k, n(k.cost), n(year.get(k.equipment_id)?.failures)), f12: n(year.get(k.equipment_id)?.failures) }))
    .sort((a, b) => b.score - a.score);
  const replace = rows.filter((r) => r.score >= 70), plan = rows.filter((r) => r.score >= 50 && r.score < 70);
  const budget = (l: typeof rows) => l.reduce((s, r) => s + n(r.k.purchase_price), 0);
  return (
    <>
      <PageHeader title="Plan de renouvellement des équipements" subtitle="Priorités d'investissement : âge au regard de la durée de vie, coût de maintenance cumulé, pannes de l'année et criticité" actions={<PrintButton />} />
      <MaintenanceNav current="/maintenance/renouvellement" />
      <div className="mb-6 grid gap-4 sm:grid-cols-4" data-renouvellement-stats>
        <Stat label="À remplacer" value={String(replace.length)} hint={`budget indicatif ${fcfa(budget(replace))}`} />
        <Stat label="À planifier" value={String(plan.length)} hint={`budget indicatif ${fcfa(budget(plan))}`} />
        <Stat label="Équipements suivis" value={String(rows.length)} />
        <Stat label="Sans durée de vie renseignée" value={String(rows.filter((r) => !r.k.lifetime_years).length)} hint="à compléter dans la fiche" />
      </div>
      <Table head={["Équipement", "Catégorie", "Âge / durée de vie", "Coût cumulé / prix d'achat", "Pannes (12 mois)", "Criticité", "Score", "Priorité"]} empty="Aucun équipement.">
        {rows.map((r) => {
          const p = PRIORITY(r.score);
          return (
            <tr key={r.k.equipment_id} data-renouveler={r.k.name} data-score={r.score}>
              <Td><Link className="font-semibold text-primary" href={`/maintenance/equipements/${r.k.equipment_id}`}>{r.k.name}</Link><div className="text-xs text-muted">{r.k.inventory_number} · {EQ_STATUS[r.k.status]?.label}</div></Td>
              <Td className="text-sm">{EQ_CATEGORY[r.k.category] ?? r.k.category}</Td>
              <Td className="text-sm">{r.age !== null ? `${r.age.toFixed(1).replace(".", ",")} an(s)` : "—"}{r.k.lifetime_years ? ` / ${r.k.lifetime_years} ans` : ""}{r.ageR !== null && r.ageR >= 1 ? <> <Badge tone="danger">amorti</Badge></> : null}</Td>
              <Td className="text-sm tabular-nums">{fcfa(r.k.cost)}{r.costR !== null ? ` (${Math.round(r.costR * 100)} %)` : ""}</Td>
              <Td>{r.f12}</Td><Td>{CRITICALITY[r.k.criticality]}</Td>
              <Td className="font-semibold tabular-nums">{r.score}</Td><Td><Badge tone={p.tone}>{p.label}</Badge></Td>
            </tr>);
        })}
      </Table>
      <p className="mt-3 text-xs text-muted">Score sur 100 : âge rapporté à la durée de vie (40 points, plafond à 150 %), coût de maintenance cumulé rapporté au prix d&apos;achat (30 points, plein à 50 %), pannes des 12 derniers mois (20 points, plein à 6), équipement vital (10 points). Un équipement hors service compte au moins 80. À partir de 70 : à remplacer ; de 50 à 69 : à planifier. Le budget indiqué reprend le prix d&apos;achat d&apos;origine.</p>
    </>
  );
}
