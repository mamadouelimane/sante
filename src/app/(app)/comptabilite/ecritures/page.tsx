import Link from "next/link";
import { Badge, LinkButton, PageHeader, Table, Td } from "@/components/ui";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fcfa } from "@/lib/format";
import { ACCOUNTING, ACCOUNTING_VIEW } from "@/lib/types";
import { JOURNALS, SOURCE, period } from "@/lib/accounting";
import { AccountingNav, PeriodForm } from "../nav";

export const metadata = { title: "Écritures comptables" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(ACCOUNTING_VIEW);
  const sp = await searchParams;
  const { du, au } = period(sp);
  const supabase = await createClient();
  let q = supabase.from("journal_entries").select("id, number, journal, entry_date, label, source_type, status, reverses, entry_lines(debit)")
    .gte("entry_date", du).lte("entry_date", au).order("entry_date", { ascending: false }).order("number", { ascending: false }).limit(500);
  if (sp.journal && JOURNALS[sp.journal]) q = q.eq("journal", sp.journal);
  const { data } = await q;
  const rows = (data ?? []) as unknown as { id: string; number: string | null; journal: string; entry_date: string; label: string; source_type: string; status: string; reverses: string | null; entry_lines: { debit: number }[] }[];
  const total = rows.reduce((s, e) => s + e.entry_lines.reduce((t, l) => t + Number(l.debit), 0), 0);
  const qs = new URLSearchParams({ du, au, ...(sp.journal ? { journal: sp.journal } : {}) });
  return (
    <>
      <PageHeader title="Écritures comptables" subtitle="Journaux de ventes, caisse, banque, monnaie électronique, achats et opérations diverses"
        actions={<>
          <LinkButton prefetch={false} variant="secondary" href={`/comptabilite/export/journal?${qs}`}>Exporter (CSV)</LinkButton>
          {can(staff, ACCOUNTING) && <LinkButton href="/comptabilite/ecritures/nouvelle">Saisir une écriture</LinkButton>}
        </>} />
      <AccountingNav current="/comptabilite/ecritures" />
      <PeriodForm du={du} au={au} extra={
        <label className="flex flex-col gap-1 text-sm font-medium">Journal
          <select name="journal" defaultValue={sp.journal ?? ""} className="rounded-lg border border-line px-3 py-2">
            <option value="">Tous</option>{Object.entries(JOURNALS).map(([k, v]) => <option key={k} value={k}>{k} — {v}</option>)}
          </select></label>} />
      <p className="mb-3 text-sm text-muted">{rows.length} écriture(s) · total des mouvements {fcfa(total)}</p>
      <Table head={["N°", "Date", "Journal", "Libellé", "Origine", "Montant", "État"]} empty="Aucune écriture sur la période.">
        {rows.map((e) => (
          <tr key={e.id}>
            <Td><Link className="font-semibold text-primary" href={`/comptabilite/ecritures/${e.id}`}>{e.number ?? "brouillon"}</Link></Td>
            <Td>{dateFr(e.entry_date)}</Td><Td title={JOURNALS[e.journal]}>{e.journal}</Td><Td className="text-sm">{e.label}</Td>
            <Td className="text-sm text-muted">{SOURCE[e.source_type]}{e.reverses ? " · contre-passation" : ""}</Td>
            <Td className="tabular-nums">{fcfa(e.entry_lines.reduce((t, l) => t + Number(l.debit), 0))}</Td>
            <Td><Badge tone={e.status === "validee" ? "ok" : "warn"}>{e.status === "validee" ? "Validée" : "Brouillon"}</Badge></Td>
          </tr>))}
      </Table>
    </>
  );
}
