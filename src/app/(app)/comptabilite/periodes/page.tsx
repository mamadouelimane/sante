import { Badge, Button, Notice, PageHeader, Table, Td } from "@/components/ui";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr, fcfa, todayISO } from "@/lib/format";
import { ACCOUNTING, ACCOUNTING_VIEW } from "@/lib/types";
import { monthLabel } from "@/lib/accounting";
import { AccountingNav } from "../nav";
import { setPeriod } from "../actions";

export const metadata = { title: "Clôtures mensuelles" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(ACCOUNTING_VIEW);
  const sp = await searchParams;
  const supabase = await createClient();
  const t = todayISO();
  const months = Array.from({ length: 12 }, (_, i) => {
    const d = new Date(Date.UTC(Number(t.slice(0, 4)), Number(t.slice(5, 7)) - 1 - i, 1));
    return d.toISOString().slice(0, 10);
  });
  const [{ data: periods }, { data: entries }] = await Promise.all([
    supabase.from("fiscal_periods").select("month, closed_at, closer:profiles!fiscal_periods_closed_by_fkey(full_name)").gte("month", months[11]),
    supabase.from("journal_entries").select("entry_date, status, entry_lines(debit)").gte("entry_date", months[11]).limit(20000),
  ]);
  const P = new Map((periods ?? []).map((p) => [p.month, p as unknown as { closed_at: string | null; closer: { full_name: string } | null }]));
  const stats = (m: string) => {
    const es = (entries ?? []).filter((e) => e.entry_date.slice(0, 7) === m.slice(0, 7));
    return { n: es.length, drafts: es.filter((e) => e.status !== "validee").length, amt: es.reduce((s, e) => s + (e.entry_lines as { debit: number }[]).reduce((u, l) => u + Number(l.debit), 0), 0) };
  };
  return (
    <>
      <PageHeader title="Clôtures mensuelles" subtitle="Une période close n'accepte plus aucune écriture ; seul l'administrateur peut la rouvrir" />
      <AccountingNav current="/comptabilite/periodes" />
      {sp.ok && <Notice tone="ok">{sp.ok === "close" ? "Période clôturée." : "Période rouverte."}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <Notice tone="info">Avant de clôturer : générez les écritures en attente (tableau de bord), vérifiez la balance et rapprochez la caisse et la banque.</Notice>
      <Table head={["Mois", "Écritures", "Mouvements", "État", ""]}>
        {months.map((m) => {
          const p = P.get(m), s = stats(m), closed = !!p?.closed_at;
          return (
            <tr key={m} data-month={m}>
              <Td className="font-semibold capitalize">{monthLabel(m)}</Td>
              <Td>{s.n}{s.drafts > 0 && <span className="text-warn"> · {s.drafts} brouillon(s)</span>}</Td>
              <Td className="tabular-nums">{fcfa(s.amt)}</Td>
              <Td>{closed ? <><Badge tone="neutral">Close</Badge> <span className="text-xs text-muted">{dateTimeFr(p!.closed_at!)}{p!.closer ? ` · ${p!.closer.full_name}` : ""}</span></> : <Badge tone="ok">Ouverte</Badge>}</Td>
              <Td>
                {!closed && can(staff, ACCOUNTING) && m < t.slice(0, 8) + "01" && <form action={setPeriod.bind(null, m, true)}><Button variant="secondary" data-close={m}>Clôturer</Button></form>}
                {closed && can(staff, ["admin"]) && <form action={setPeriod.bind(null, m, false)}><Button variant="ghost" data-reopen={m}>Rouvrir</Button></form>}
              </Td>
            </tr>);
        })}
      </Table>
    </>
  );
}
