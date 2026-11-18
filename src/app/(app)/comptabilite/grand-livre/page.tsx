import Link from "next/link";
import { LinkButton, PageHeader, Table, Td } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fcfa } from "@/lib/format";
import { ACCOUNTING_VIEW } from "@/lib/types";
import { period, type BalanceRow } from "@/lib/accounting";
import { AccountingNav, PeriodForm } from "../nav";

export const metadata = { title: "Grand livre" };
type L = { id: string; label: string | null; partner: string | null; debit: number; credit: number; department: { code: string | null } | null;
  entry: { id: string; number: string; entry_date: string; journal: string; label: string } };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(ACCOUNTING_VIEW);
  const sp = await searchParams;
  const { du, au } = period(sp);
  const supabase = await createClient();
  const { data: accs } = await supabase.from("accounts").select("number, label").order("number");
  const compte = (accs ?? []).some((a) => a.number === sp.compte) ? sp.compte : null;
  const veille = new Date(new Date(du + "T12:00:00Z").getTime() - 86_400_000).toISOString().slice(0, 10);
  let lines: L[] = [], opening = 0;
  if (compte) {
    const [{ data }, { data: before }] = await Promise.all([
      supabase.from("entry_lines").select("id, label, partner, debit, credit, department:departments(code), entry:journal_entries!inner(id, number, entry_date, journal, label, status)")
        .eq("account", compte).eq("entry.status", "validee").gte("entry.entry_date", du).lte("entry.entry_date", au).limit(5000),
      supabase.rpc("account_balance", { p_from: "2000-01-01", p_to: veille }),
    ]);
    lines = ((data ?? []) as unknown as L[]).sort((a, b) => a.entry.entry_date.localeCompare(b.entry.entry_date) || (a.entry.number ?? "").localeCompare(b.entry.number ?? ""));
    opening = Number(((before ?? []) as BalanceRow[]).find((r) => r.account === compte)?.solde ?? 0);
  }
  let run = opening;
  const td = lines.reduce((s, l) => s + Number(l.debit), 0), tc = lines.reduce((s, l) => s + Number(l.credit), 0);
  const signed = (n: number) => `${fcfa(Math.abs(n))} ${n > 0 ? "D" : n < 0 ? "C" : ""}`;
  return (
    <>
      <PageHeader title="Grand livre" subtitle="Détail des mouvements d'un compte avec solde progressif"
        actions={compte ? <LinkButton prefetch={false} variant="secondary" href={`/comptabilite/export/grand-livre?compte=${compte}&du=${du}&au=${au}`}>Exporter (CSV)</LinkButton> : undefined} />
      <AccountingNav current="/comptabilite/grand-livre" />
      <PeriodForm du={du} au={au} extra={
        <label className="flex flex-col gap-1 text-sm font-medium">Compte
          <select name="compte" defaultValue={compte ?? ""} className="rounded-lg border border-line px-3 py-2" required>
            <option value="" disabled>Choisir…</option>{(accs ?? []).map((a) => <option key={a.number} value={a.number}>{a.number} — {a.label}</option>)}
          </select></label>} />
      {!compte ? <p className="text-sm text-muted">Choisissez un compte (ou cliquez un compte dans la balance).</p> : (
        <Table head={["Date", "Pièce", "Jnl", "Libellé", "Service", "Débit", "Crédit", "Solde"]}>
          <tr className="bg-bg text-sm"><Td colSpan={7}>Solde au {dateFr(veille)}</Td><Td className="tabular-nums font-semibold">{signed(opening)}</Td></tr>
          {lines.map((l) => {
            run += Number(l.debit) - Number(l.credit);
            return (
              <tr key={l.id}>
                <Td>{dateFr(l.entry.entry_date)}</Td>
                <Td><Link className="text-primary" href={`/comptabilite/ecritures/${l.entry.id}`}>{l.entry.number}</Link></Td>
                <Td>{l.entry.journal}</Td><Td className="text-sm">{l.entry.label}{l.label && l.label !== l.entry.label && <div className="text-xs text-muted">{l.label}</div>}</Td>
                <Td className="text-sm">{l.department?.code ?? ""}</Td>
                <Td className="tabular-nums">{Number(l.debit) ? fcfa(l.debit) : ""}</Td><Td className="tabular-nums">{Number(l.credit) ? fcfa(l.credit) : ""}</Td>
                <Td className="tabular-nums">{signed(run)}</Td>
              </tr>);
          })}
          <tr className="font-bold"><Td colSpan={5}>Total de la période · solde au {dateFr(au)}</Td><Td className="tabular-nums">{fcfa(td)}</Td><Td className="tabular-nums">{fcfa(tc)}</Td><Td className="tabular-nums" data-closing={run}>{signed(run)}</Td></tr>
        </Table>)}
    </>
  );
}
