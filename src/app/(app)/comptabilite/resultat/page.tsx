import Link from "next/link";
import { Card, LinkButton, PageHeader, Table, Td } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { fcfa } from "@/lib/format";
import { ACCOUNTING_VIEW } from "@/lib/types";
import { RESULT_SECTIONS, period, type BalanceRow } from "@/lib/accounting";
import { AccountingNav, PeriodForm } from "../nav";

export const metadata = { title: "Compte de résultat" };
type R = { department_id: string | null; produits: number; charges: number };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(ACCOUNTING_VIEW);
  const { du, au } = period(await searchParams);
  const supabase = await createClient();
  const [{ data: bal }, { data: res }, { data: deps }] = await Promise.all([
    supabase.rpc("account_balance", { p_from: du, p_to: au }),
    supabase.rpc("department_result", { p_from: du, p_to: au }),
    supabase.from("departments").select("id, code, name, pole").order("sort").order("name"),
  ]);
  const rows = ((bal ?? []) as BalanceRow[]).filter((r) => "67".includes(r.account[0]));
  const sections = RESULT_SECTIONS.map((s) => {
    const rs = rows.filter((r) => s.match(r.account));
    return { ...s, rows: rs, total: rs.reduce((t, r) => t + (s.side === "produit" ? -Number(r.solde) : Number(r.solde)), 0) };
  });
  const P = sections.filter((s) => s.side === "produit").reduce((t, s) => t + s.total, 0);
  const C = sections.filter((s) => s.side === "charge").reduce((t, s) => t + s.total, 0);
  const byDep = new Map(((res ?? []) as R[]).map((r) => [r.department_id ?? "", r]));
  const depRows = (deps ?? []).map((d) => ({ ...d, p: Number(byDep.get(d.id)?.produits ?? 0), c: Number(byDep.get(d.id)?.charges ?? 0) })).filter((d) => d.p || d.c).sort((a, b) => b.p - b.c - (a.p - a.c));
  const common = byDep.get("");
  return (
    <>
      <PageHeader title="Compte de résultat" subtitle="Global par nature (SYSCOHADA) et analytique par service"
        actions={<LinkButton prefetch={false} variant="secondary" href={`/comptabilite/export/resultat?du=${du}&au=${au}`}>Exporter par service (CSV)</LinkButton>} />
      <AccountingNav current="/comptabilite/resultat" />
      <PeriodForm du={du} au={au} />
      <div className="grid gap-6 lg:grid-cols-2">
        {(["produit", "charge"] as const).map((side) => (
          <Card key={side} title={side === "produit" ? "Produits" : "Charges"}>
            <table className="w-full text-sm">
              <tbody>
                {sections.filter((s) => s.side === side).map((s) => [
                  <tr key={s.key} className="border-t border-line"><td className="py-2 font-semibold">{s.label}</td><td className="py-2 text-right font-semibold tabular-nums">{fcfa(s.total)}</td></tr>,
                  ...s.rows.map((r) => <tr key={r.account} className="text-muted"><td className="pl-4"><span className="font-mono">{r.account}</span> {r.label}</td><td className="text-right tabular-nums">{fcfa(side === "produit" ? -r.solde : r.solde)}</td></tr>),
                ])}
                <tr className="border-t-2 border-ink font-bold"><td className="py-2">Total des {side === "produit" ? "produits" : "charges"}</td><td className="py-2 text-right tabular-nums" data-total={side}>{fcfa(side === "produit" ? P : C)}</td></tr>
              </tbody>
            </table>
          </Card>))}
      </div>
      <div className={`my-6 rounded-[var(--radius-card)] border p-5 text-lg font-bold ${P - C >= 0 ? "border-ok text-ok" : "border-danger text-danger"}`} data-result={P - C}>
        Résultat de la période : {fcfa(P - C)} ({P - C >= 0 ? "bénéfice" : "perte"})
      </div>
      <h2 className="mb-3 text-lg font-bold">Résultat par service (comptabilité analytique)</h2>
      <Table head={["Service", "Pôle", "Produits", "Charges directes", "Marge", "Taux de couverture"]} empty="Aucun produit ni charge affecté à un service sur la période.">
        {depRows.map((d) => (
          <tr key={d.id} data-dep={d.code ?? d.name}>
            <Td><Link className="font-semibold text-primary" href={`/services/${d.id}`}>{d.code ? `${d.code} — ` : ""}{d.name}</Link></Td>
            <Td className="text-sm">{d.pole ?? "—"}</Td>
            <Td className="tabular-nums">{fcfa(d.p)}</Td><Td className="tabular-nums">{fcfa(d.c)}</Td>
            <Td className={`tabular-nums font-semibold ${d.p - d.c < 0 ? "text-danger" : ""}`}>{fcfa(d.p - d.c)}</Td>
            <Td className="tabular-nums">{d.c ? `${Math.round((100 * d.p) / d.c)} %` : "—"}</Td>
          </tr>))}
        {common && (Number(common.produits) || Number(common.charges)) ? (
          <tr className="bg-bg"><Td className="font-semibold">Charges et produits communs</Td><Td className="text-sm">non affectés</Td>
            <Td className="tabular-nums">{fcfa(common.produits)}</Td><Td className="tabular-nums">{fcfa(common.charges)}</Td><Td className="tabular-nums font-semibold">{fcfa(Number(common.produits) - Number(common.charges))}</Td><Td /></tr>) : null}
      </Table>
      <p className="mt-2 text-xs text-muted">Les produits sont affectés au service de l’acte facturé ; les charges, au service indiqué sur la dépense ou la ligne d’écriture. Les charges sans service restent communes.</p>
    </>
  );
}
