import { Badge, Button, Card, Field, Input, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { ACCOUNTING, ACCOUNTING_VIEW } from "@/lib/types";
import { JOURNAL_KIND, loadJournals } from "@/lib/accounting";
import { AccountingNav } from "../nav";
import { saveJournal, toggleJournal } from "../journal-actions";

export const metadata = { title: "Journaux comptables" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(ACCOUNTING_VIEW);
  const sp = await searchParams;
  const supabase = await createClient();
  const [journals, { data: accs }, { data: counts }] = await Promise.all([
    loadJournals(supabase, true),
    supabase.from("accounts").select("number, label").eq("active", true).order("number"),
    supabase.rpc("journal_entry_counts"),
  ]);
  const n = new Map(((counts ?? []) as { journal: string; n: number }[]).map((c) => [c.journal, Number(c.n)]));
  const edit = can(staff, ACCOUNTING);
  return (
    <>
      <PageHeader title="Journaux comptables" subtitle="Chaque écriture est passée dans un journal : ventes, achats, trésorerie, opérations diverses, à-nouveaux. Créez autant de journaux que de comptes bancaires ou de caisses." />
      <AccountingNav current="/comptabilite/journaux" />
      {sp.ok && <Notice tone="ok">Journal {sp.ok} enregistré.</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <Table head={["Code", "Intitulé", "Type", "Contrepartie automatique", "Écritures", "État", ""]}>
        {journals.map((j) => (
          <tr key={j.code} data-journal={j.code}>
            <Td className="font-semibold">{j.code}</Td><Td>{j.label}</Td><Td className="text-sm">{JOURNAL_KIND[j.kind] ?? j.kind}</Td>
            <Td className="text-sm">{j.counterpart_account ?? "—"}</Td><Td className="tabular-nums">{(n.get(j.code) ?? 0).toLocaleString("fr-FR")}</Td>
            <Td><Badge tone={j.active ? "ok" : "neutral"}>{j.active ? "Ouvert" : "Fermé"}</Badge></Td>
            <Td>{edit && <form action={toggleJournal.bind(null, j.code, !j.active)}><button className="text-sm text-primary underline">{j.active ? "Fermer" : "Rouvrir"}</button></form>}</Td>
          </tr>))}
      </Table>
      {edit && (
        <Card title="Créer ou modifier un journal" className="mt-6">
          <datalist id="accounts">{(accs ?? []).map((a) => <option key={a.number} value={`${a.number} ${a.label}`} />)}</datalist>
          <form action={saveJournal} className="grid gap-3 sm:grid-cols-[8rem_2fr_1fr_2fr_auto] sm:items-end" data-form-journal>
            <Field label="Code"><Input name="code" required placeholder="BQ2" maxLength={4} /></Field>
            <Field label="Intitulé"><Input name="label" required placeholder="Banque CBAO" /></Field>
            <Field label="Type"><Select name="kind" defaultValue="tresorerie">{Object.entries(JOURNAL_KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            <Field label="Compte de contrepartie" hint="Trésorerie : la ligne de banque ou de caisse est ajoutée automatiquement"><Input name="counterpart_account" list="accounts" placeholder="5211" /></Field>
            <Button>Enregistrer</Button>
          </form>
        </Card>)}
    </>
  );
}
