import Link from "next/link";
import { LinkButton, PageHeader, Table, Td } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { fcfa } from "@/lib/format";
import { ACCOUNTING_VIEW } from "@/lib/types";
import { CLASSES, period, type BalanceRow } from "@/lib/accounting";
import { AccountingNav, PeriodForm } from "../nav";

export const metadata = { title: "Balance" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(ACCOUNTING_VIEW);
  const { du, au } = period(await searchParams);
  const supabase = await createClient();
  const { data } = await supabase.rpc("account_balance", { p_from: du, p_to: au });
  const rows = (data ?? []) as BalanceRow[];
  const classes = [...new Set(rows.map((r) => r.account[0]))];
  const sum = (rs: BalanceRow[]) => ({ d: rs.reduce((s, r) => s + Number(r.debit), 0), c: rs.reduce((s, r) => s + Number(r.credit), 0) });
  const t = sum(rows);
  const amt = (n: number) => (n ? fcfa(n) : "");
  return (
    <>
      <PageHeader title="Balance générale" subtitle="Mouvements et soldes de chaque compte sur la période (écritures validées)"
        actions={<LinkButton prefetch={false} variant="secondary" href={`/comptabilite/export/balance?du=${du}&au=${au}`}>Exporter (CSV)</LinkButton>} />
      <AccountingNav current="/comptabilite/balance" />
      <PeriodForm du={du} au={au} />
      <Table head={["Compte", "Intitulé", "Débit", "Crédit", "Solde débiteur", "Solde créditeur"]} empty="Aucun mouvement sur la période.">
        {classes.flatMap((k) => {
          const rs = rows.filter((r) => r.account[0] === k), s = sum(rs);
          return [
            <tr key={`h${k}`} className="bg-bg"><Td colSpan={6} className="font-bold">Classe {k} — {CLASSES[k]}</Td></tr>,
            ...rs.map((r) => (
              <tr key={r.account} data-account={r.account}>
                <Td><Link className="font-mono font-semibold text-primary" href={`/comptabilite/grand-livre?compte=${r.account}&du=${du}&au=${au}`}>{r.account}</Link></Td>
                <Td className="text-sm">{r.label}</Td>
                <Td className="tabular-nums">{amt(Number(r.debit))}</Td><Td className="tabular-nums">{amt(Number(r.credit))}</Td>
                <Td className="tabular-nums">{Number(r.solde) > 0 ? fcfa(r.solde) : ""}</Td><Td className="tabular-nums">{Number(r.solde) < 0 ? fcfa(-r.solde) : ""}</Td>
              </tr>)),
            <tr key={`t${k}`} className="text-sm font-semibold"><Td /><Td>Total classe {k}</Td><Td className="tabular-nums">{fcfa(s.d)}</Td><Td className="tabular-nums">{fcfa(s.c)}</Td><Td /><Td /></tr>,
          ];
        })}
        {rows.length > 0 && <tr className="font-bold"><Td /><Td>TOTAL GÉNÉRAL</Td><Td className="tabular-nums" data-total-debit={t.d}>{fcfa(t.d)}</Td><Td className="tabular-nums" data-total-credit={t.c}>{fcfa(t.c)}</Td>
          <Td colSpan={2} className={t.d === t.c ? "text-ok" : "text-danger"} data-balanced={t.d === t.c ? "1" : "0"}>{t.d === t.c ? "Balance équilibrée" : `Écart ${fcfa(t.d - t.c)}`}</Td></tr>}
      </Table>
    </>
  );
}
