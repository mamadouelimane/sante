import Link from "next/link";
import { Badge, Button, Notice, PageHeader, Table, Td } from "@/components/ui";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr, fcfa, todayISO } from "@/lib/format";
import { ACCOUNTING_VIEW } from "@/lib/types";
import { AccountingNav } from "../nav";
import { allocateResult, closeYear } from "./actions";

export const metadata = { title: "Exercices comptables" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(ACCOUNTING_VIEW);
  const sp = await searchParams;
  const admin = can(staff, ["admin"]);
  const supabase = await createClient();
  const now = new Date().getUTCFullYear();
  const [{ data: fys }, { data: first }] = await Promise.all([
    supabase.from("fiscal_years").select("year, closed_at, result, allocation_entry, closer:profiles!fiscal_years_closed_by_fkey(full_name)"),
    supabase.from("journal_entries").select("entry_date").order("entry_date").limit(1).maybeSingle(),
  ]);
  const start = Math.min(first?.entry_date ? Number(first.entry_date.slice(0, 4)) : now, now);
  const F = new Map((fys ?? []).map((y) => [y.year, y as unknown as { closed_at: string | null; result: number | null; allocation_entry: string | null; closer: { full_name: string } | null }]));
  const years = Array.from({ length: now - start + 1 }, (_, i) => now - i);
  const results = await Promise.all(years.map(async (y) => (F.get(y)?.closed_at ? Number(F.get(y)!.result) : Number((await supabase.rpc("year_result", { p_year: y })).data ?? 0))));
  const firstOpen = [...years].reverse().find((y) => !F.get(y)?.closed_at);
  return (
    <>
      <PageHeader title="Exercices comptables" subtitle="Clôture annuelle, détermination du résultat et affectation" />
      <AccountingNav current="/comptabilite/exercices" />
      {sp.ok && <Notice tone="ok">{sp.ok === "cloture" ? `Exercice ${sp.annee} clôturé : le résultat est porté au compte 13.` : `Résultat ${sp.annee} affecté.`}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <Notice tone="info">Ordre des travaux : clôturer chaque mois (onglet Clôtures) sauf décembre, passer les inventaires (amortissements, dépréciations des créances, variation des stocks), contrôler les états, puis clôturer l’exercice. Les soldes des comptes de bilan sont repris automatiquement à l’ouverture de l’exercice suivant.</Notice>
      <Table head={["Exercice", "Résultat", "État", "Affectation", ""]}>
        {years.map((y, i) => {
          const f = F.get(y), closed = !!f?.closed_at, res = results[i];
          return (
            <tr key={y} data-year={y}>
              <Td className="font-semibold"><Link className="text-primary" href={`/comptabilite/etats?annee=${y}`}>{y}</Link></Td>
              <Td className={`tabular-nums font-semibold ${res < 0 ? "text-danger" : "text-ok"}`} data-result={res}>{fcfa(res)} {res < 0 ? "(perte)" : "(bénéfice)"}</Td>
              <Td>{closed ? <><Badge tone="ok">Clôturé</Badge> <span className="text-xs text-muted">{dateTimeFr(f!.closed_at!)}{f?.closer ? ` — ${f.closer.full_name}` : ""}</span></> : <Badge tone={y < now ? "warn" : "info"}>{y < now ? "À clôturer" : "En cours"}</Badge>}</Td>
              <Td>{f?.allocation_entry ? <Badge tone="ok">Affecté</Badge> : closed ? (admin ? (
                <form action={allocateResult.bind(null, y)} className="flex flex-wrap items-end gap-2" data-allocate={y}>
                  {res > 0 && <label className="text-xs">Mise en réserve (1061)<input name="reserves" type="number" min={0} max={res} defaultValue={0} className="block w-36 rounded border border-line px-2 py-1" /></label>}
                  <label className="text-xs">Date de la décision<input name="date" type="date" required defaultValue={todayISO()} className="block rounded border border-line px-2 py-1" /></label>
                  <Button variant="secondary">Affecter{res > 0 ? " (solde en report à nouveau)" : " en report à nouveau débiteur"}</Button>
                </form>) : "À décider") : "—"}</Td>
              <Td>{!closed && y < now && admin && y === firstOpen && (
                <form action={closeYear.bind(null, y)}><Button>Clôturer l’exercice {y}</Button></form>)}</Td>
            </tr>);
        })}
      </Table>
    </>
  );
}
