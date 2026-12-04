import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Button, Card, Field, Input, Notice, PageHeader, Table, Td } from "@/components/ui";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr, fcfa, todayISO } from "@/lib/format";
import { ACCOUNTING, ACCOUNTING_VIEW } from "@/lib/types";
import { JOURNALS, SOURCE } from "@/lib/accounting";
import { AccountingNav } from "../../nav";
import { reverseEntry } from "../../actions";

export const metadata = { title: "Écriture comptable" };
const SOURCE_LINK: Record<string, (id: string) => string> = {
  facture: (id) => `/factures/${id}`, annulation: (id) => `/factures/${id}`, depense: (id) => `/comptabilite/depenses/${id}`, reglement_organisme: (id) => `/tiers-payant/${id}`,
};

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(ACCOUNTING_VIEW);
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: e } = await supabase.from("journal_entries")
    .select("id, number, journal, entry_date, label, source_type, source_id, status, reverses, validated_at, author:profiles!journal_entries_created_by_fkey(full_name), entry_lines(id, account, label, debit, credit, partner, department:departments(code, name))")
    .eq("id", id).maybeSingle();
  if (!e) notFound();
  const { data: rev } = await supabase.from("journal_entries").select("id, number").eq("reverses", id).maybeSingle();
  const { data: orig } = e.reverses ? await supabase.from("journal_entries").select("id, number").eq("id", e.reverses).maybeSingle() : { data: null };
  const lines = (e.entry_lines ?? []) as unknown as { id: string; account: string; label: string | null; debit: number; credit: number; partner: string | null; department: { code: string; name: string } | null }[];
  lines.sort((a, b) => Number(b.debit) - Number(a.debit) || a.account.localeCompare(b.account));
  const { data: accs } = await supabase.from("accounts").select("number, label").in("number", [...new Set(lines.map((l) => l.account))]);
  const accLabel = Object.fromEntries((accs ?? []).map((a) => [a.number, a.label]));
  const d = lines.reduce((s, l) => s + Number(l.debit), 0), c = lines.reduce((s, l) => s + Number(l.credit), 0);
  const link = e.source_id && SOURCE_LINK[e.source_type]?.(e.source_id);
  return (
    <>
      <PageHeader title={`Écriture ${e.number ?? "(brouillon)"}`} subtitle={`${(JOURNALS[e.journal] ?? `Journal ${e.journal}`)} · ${dateFr(e.entry_date)}`} />
      <AccountingNav current="/comptabilite/ecritures" />
      {sp.ok && <Notice tone="ok">{sp.ok === "contrepassee" ? "Contre-passation enregistrée et validée." : "Écriture enregistrée et validée."}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <Card className="mb-6">
        <div className="grid gap-2 text-sm sm:grid-cols-2">
          <div><span className="text-muted">Libellé :</span> <b data-label>{e.label}</b></div>
          <div><span className="text-muted">Origine :</span> {SOURCE[e.source_type]}{link && <> — <Link className="text-primary" href={link}>voir la pièce</Link></>}</div>
          <div><span className="text-muted">État :</span> <Badge tone={e.status === "validee" ? "ok" : "warn"}>{e.status === "validee" ? "Validée" : "Brouillon"}</Badge>{e.validated_at && <span className="text-muted"> le {dateTimeFr(e.validated_at)}</span>}</div>
          <div><span className="text-muted">Saisie par :</span> {(e.author as unknown as { full_name: string } | null)?.full_name ?? "génération automatique"}</div>
          {orig && <div><span className="text-muted">Contre-passe :</span> <Link className="text-primary" href={`/comptabilite/ecritures/${orig.id}`}>{orig.number}</Link></div>}
          {rev && <div><span className="text-muted">Contre-passée par :</span> <Link className="text-primary" href={`/comptabilite/ecritures/${rev.id}`}>{rev.number}</Link></div>}
        </div>
      </Card>
      <Table head={["Compte", "Libellé", "Service (analytique)", "Débit", "Crédit"]}>
        {lines.map((l) => (
          <tr key={l.id} data-line={l.account}>
            <Td><Link className="font-mono font-semibold text-primary" href={`/comptabilite/grand-livre?compte=${l.account}`}>{l.account}</Link><div className="text-xs text-muted">{accLabel[l.account]}</div></Td>
            <Td className="text-sm">{l.label}{l.partner && l.partner !== l.label && <div className="text-xs text-muted">{l.partner}</div>}</Td>
            <Td className="text-sm">{l.department ? `${l.department.code} — ${l.department.name}` : "—"}</Td>
            <Td className="tabular-nums">{Number(l.debit) ? fcfa(l.debit) : ""}</Td><Td className="tabular-nums">{Number(l.credit) ? fcfa(l.credit) : ""}</Td>
          </tr>))}
        <tr className="font-bold"><Td /><Td>Total</Td><Td /><Td className="tabular-nums" data-total-debit>{fcfa(d)}</Td><Td className="tabular-nums">{fcfa(c)}</Td></tr>
      </Table>
      {can(staff, ACCOUNTING) && e.status === "validee" && !rev && !e.reverses && (
        <Card title="Corriger cette écriture" className="mt-6">
          <p className="mb-3 text-sm text-muted">Une écriture validée ne se modifie pas : on la contre-passe (écriture inverse), puis on saisit l’écriture correcte.</p>
          <form action={reverseEntry.bind(null, e.id)} className="flex flex-wrap items-end gap-3">
            <Field label="Date de la contre-passation"><Input type="date" name="entry_date" defaultValue={todayISO()} /></Field>
            <Button variant="danger" data-reverse>Contre-passer</Button>
          </form>
        </Card>)}
    </>
  );
}
