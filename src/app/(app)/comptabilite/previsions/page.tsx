import { Card, Notice, PageHeader, Stat, Table, Td } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fcfa } from "@/lib/format";
import { ACCOUNTING_VIEW } from "@/lib/types";
import { PAYER_KIND } from "@/lib/labels";
import { LineChart } from "@/components/line-chart";
import { AccountingNav } from "../nav";

export const metadata = { title: "Prévision de trésorerie" };
type W = { week_start: string; payers: number; patients: number; expenses: number; payroll: number; orders: number };
type D = { payer_id: string; payer: string; kind: string; contract_days: number; observed_days: number | null; samples: number; recovery: number | null; outstanding: number };

export default async function Page() {
  await requireRole(ACCOUNTING_VIEW);
  const supabase = await createClient();
  const [{ data: w, error }, { data: d }, { data: f }] = await Promise.all([
    supabase.rpc("cash_forecast", { p_weeks: 13 }),
    supabase.rpc("payer_delays"),
    supabase.rpc("treasury_forecast"),
  ]);
  const soldes = ((f as { soldes?: Record<string, number> } | null)?.soldes ?? {});
  const opening = Object.values(soldes).reduce((s, v) => s + Number(v), 0);
  let bal = opening;
  const weeks = ((w ?? []) as W[]).map((x) => {
    const inflow = Number(x.payers) + Number(x.patients), outflow = Number(x.expenses) + Number(x.payroll) + Number(x.orders);
    const open = bal; bal += inflow - outflow;
    return { ...x, inflow, outflow, open, close: bal };
  });
  const low = weeks.reduce((m, x) => (x.close < m.close ? x : m), weeks[0] ?? { close: 0, week_start: "" });
  const delays = ((d ?? []) as D[]).filter((x) => Number(x.outstanding) > 0).sort((a, b) => Number(b.outstanding) - Number(a.outstanding));
  return (
    <>
      <PageHeader title="Prévision de trésorerie sur 13 semaines" subtitle="Encaissements attendus selon le délai de paiement réellement observé de chaque organisme ; décaissements selon les échéances connues" />
      <AccountingNav current="/comptabilite/previsions" />
      {error && <Notice tone="danger">{error.message}</Notice>}
      <div className="mb-6 grid gap-4 sm:grid-cols-4">
        <Stat label="Trésorerie actuelle" value={fcfa(opening)} hint="banques, monnaie électronique et caisses" />
        <Stat label="Encaissements attendus" value={fcfa(weeks.reduce((s, x) => s + x.inflow, 0))} />
        <Stat label="Décaissements prévus" value={fcfa(weeks.reduce((s, x) => s + x.outflow, 0))} />
        <Stat label="Point bas" value={<span className={low.close < 0 ? "text-danger" : ""} data-low={low.close}>{fcfa(low.close)}</span>} hint={low.week_start ? `semaine du ${dateFr(low.week_start)}` : undefined} />
      </div>
      {low.close < 0 && <Notice tone="danger">Trésorerie négative prévue la semaine du {dateFr(low.week_start)} : relancez les organismes en retard, échelonnez les dépenses ou mobilisez une facilité de caisse.</Notice>}
      <Card title="Solde prévisionnel en fin de semaine" className="mb-6">
        <LineChart title="Solde prévisionnel" series={[{ name: "Solde", color: "var(--color-primary)", points: weeks.map((x, i) => ({ x: i + 1, y: Math.round(x.close / 1000) })), dots: true }]}
          xFormat={(v) => `S${v}`} yLabel="milliers de FCFA" band={{ from: Math.min(0, ...weeks.map((x) => x.close / 1000)), to: 0, color: "rgba(220,38,38,0.08)" }} />
      </Card>
      <Table head={["Semaine du", "Organismes", "Échéanciers patients", "Fournisseurs", "Salaires", "Commandes engagées", "Solde fin de semaine"]}>
        {weeks.map((x) => (
          <tr key={x.week_start} data-week={x.week_start}>
            <Td>{dateFr(x.week_start)}</Td><Td className="tabular-nums text-ok">{fcfa(Number(x.payers))}</Td><Td className="tabular-nums text-ok">{fcfa(Number(x.patients))}</Td>
            <Td className="tabular-nums">{fcfa(Number(x.expenses))}</Td><Td className="tabular-nums">{fcfa(Number(x.payroll))}</Td><Td className="tabular-nums">{fcfa(Number(x.orders))}</Td>
            <Td className={`tabular-nums font-semibold ${x.close < 0 ? "text-danger" : ""}`}>{fcfa(x.close)}</Td>
          </tr>))}
      </Table>
      <p className="mt-2 mb-6 text-xs text-muted">Les créances dont la date attendue est passée sont reportées sur la première semaine. Les montants des organismes sont pondérés par leur taux de recouvrement observé (rejets). Les restes à charge des patients sans échéancier ne sont pas comptés.</p>
      <Card title="Délais de paiement des organismes (12 derniers mois)">
        <Table head={["Organisme", "Type", "Délai contractuel", "Délai observé", "Bordereaux réglés", "Recouvrement", "Encours"]} empty="Aucun encours.">
          {delays.map((x) => (
            <tr key={x.payer_id} data-delay={x.payer}>
              <Td>{x.payer}</Td><Td className="text-sm">{PAYER_KIND[x.kind] ?? x.kind}</Td><Td>{x.contract_days} j</Td>
              <Td className={x.observed_days !== null && x.observed_days > x.contract_days ? "font-semibold text-danger" : ""}>{x.observed_days !== null ? `${x.observed_days} j` : "—"}</Td>
              <Td>{x.samples}</Td><Td>{x.recovery !== null ? `${Math.round(Number(x.recovery) * 100)} %` : "—"}</Td><Td className="tabular-nums">{fcfa(Number(x.outstanding))}</Td>
            </tr>))}
        </Table>
      </Card>
    </>
  );
}
