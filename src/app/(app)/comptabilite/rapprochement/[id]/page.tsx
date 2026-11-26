import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, Input, Notice, PageHeader, Select, Stat, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fcfa } from "@/lib/format";
import { ACCOUNTING_VIEW } from "@/lib/types";
import { AccountingNav } from "../../nav";
import { autoMatch, bookLine, matchLine } from "../../rapprochement-actions";

export const metadata = { title: "Relevé" };
export const dynamic = "force-dynamic";
const TREASURY: Record<string, string> = { "521": "Banque", "5215": "Wave", "5216": "Orange Money" };
const BOOK_ACCOUNTS: [string, string][] = [["631", "Frais bancaires"], ["671", "Intérêts et agios"], ["7718", "Produits financiers"], ["4112", "Règlement d'organisme"], ["4111", "Règlement de patient"], ["401", "Paiement fournisseur"], ["585", "Virement interne"], ["758", "Produits divers"]];

type BL = { id: string; op_date: string; label: string; reference: string | null; amount: number; matched_line_id: string | null; matched_how: string | null; line: { id: string; label: string | null; entry: { id: string; number: string | null; label: string; entry_date: string } } | null };
type Cand = { id: string; debit: number; credit: number; label: string | null; entry: { id: string; number: string | null; label: string; entry_date: string } };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(ACCOUNTING_VIEW);
  const { id } = await params; const sp = await searchParams;
  const supabase = await createClient();
  const { data: s } = await supabase.from("bank_statements").select("*").eq("id", id).maybeSingle();
  if (!s) notFound();
  const from = new Date(new Date(s.period_from).getTime() - 10 * 864e5).toISOString().slice(0, 10);
  const to = new Date(new Date(s.period_to).getTime() + 10 * 864e5).toISOString().slice(0, 10);
  const [{ data: lines }, { data: rec }, { data: book }, { data: used }] = await Promise.all([
    supabase.from("bank_lines").select("id, op_date, label, reference, amount, matched_line_id, matched_how, line:entry_lines!bank_lines_matched_line_id_fkey(id, label, entry:journal_entries(id, number, label, entry_date))").eq("statement_id", id).order("op_date"),
    supabase.rpc("bank_reconciliation", { p_statement: id }),
    supabase.from("entry_lines").select("id, debit, credit, label, entry:journal_entries!inner(id, number, label, entry_date, status)").eq("account", s.account).eq("entry.status", "validee").gte("entry.entry_date", from).lte("entry.entry_date", to).limit(2000),
    supabase.from("bank_lines").select("matched_line_id").not("matched_line_id", "is", null),
  ]);
  const taken = new Set((used ?? []).map((u) => u.matched_line_id));
  const free = ((book ?? []) as unknown as Cand[]).filter((c) => !taken.has(c.id));
  const r = ((rec ?? []) as Record<string, number>[])[0] ?? {};
  const write = ["admin", "comptable"].includes(staff.role);
  const list = (lines ?? []) as unknown as BL[];
  const pending = list.filter((l) => !l.matched_line_id);
  return (
    <>
      <PageHeader title={`${s.label}`} subtitle={`${TREASURY[s.account]} (${s.account}) · du ${dateFr(s.period_from)} au ${dateFr(s.period_to)}`}
        actions={<>{write && pending.length > 0 && <form action={autoMatch.bind(null, id)}><Submit variant="secondary">Rapprocher automatiquement</Submit></form>}<Link className="text-sm text-primary" href="/comptabilite/rapprochement">← Relevés</Link></>} />
      <AccountingNav current="/comptabilite/rapprochement" />
      {sp.ok && <Notice tone="ok">{sp.ok}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="mb-6 grid gap-4 sm:grid-cols-4" data-etat>
        <Stat label="Solde du relevé" value={fcfa(Number(r.solde_releve ?? 0))} />
        <Stat label="Solde comptable" value={fcfa(Number(r.solde_comptable ?? 0))} hint={`au ${dateFr(s.period_to)}`} />
        <Stat label="Opérations rapprochées" value={`${r.lignes_rapprochees ?? 0} / ${r.lignes_releve ?? 0}`} />
        <Stat label="Écart inexpliqué" value={fcfa(Number(r.ecart ?? 0))} hint={Number(r.ecart ?? 0) === 0 ? "rapprochement équilibré" : "à analyser"} />
      </div>
      <p className="mb-4 text-xs text-muted" data-formule>
        Solde du relevé {fcfa(Number(r.solde_releve ?? 0))} − opérations du relevé non rapprochées {fcfa(Number(r.banque_non_rapproche ?? 0))} = solde comptable {fcfa(Number(r.solde_comptable ?? 0))} − écritures de la période absentes du relevé {fcfa(Number(r.compta_non_rapproche ?? 0))} {Number(r.ecart ?? 0) === 0 ? "✓" : `(écart ${fcfa(Number(r.ecart ?? 0))})`}
      </p>
      <Table head={["Date", "Opération", "Montant", "Écriture", ""]}>
        {list.map((l) => {
          const cands = free.filter((c) => (l.amount > 0 ? c.debit === l.amount : c.credit === -l.amount));
          return (
            <tr key={l.id} data-ligne={l.matched_line_id ? "rapprochee" : "a_rapprocher"}>
              <Td>{dateFr(l.op_date)}</Td>
              <Td>{l.label}{l.reference && <div className="font-mono text-xs text-muted">{l.reference}</div>}</Td>
              <Td className={`tabular-nums ${l.amount < 0 ? "text-danger" : ""}`}>{fcfa(l.amount)}</Td>
              <Td>{l.line ? <><Link className="text-primary" href={`/comptabilite/ecritures/${l.line.entry.id}`}>{l.line.entry.number}</Link> <span className="text-xs text-muted">{dateFr(l.line.entry.entry_date)} · {l.line.entry.label}</span> <Badge tone={l.matched_how === "auto" ? "info" : "ok"}>{l.matched_how === "auto" ? "Automatique" : l.matched_how === "ecriture" ? "Écriture passée" : "Manuel"}</Badge></> : <Badge tone="warn">À rapprocher</Badge>}</Td>
              <Td>
                {write && l.matched_line_id && <form action={matchLine.bind(null, id, l.id)}><input type="hidden" name="entry_line" value="" /><button className="text-xs text-muted">Défaire</button></form>}
                {write && !l.matched_line_id && (
                  <div className="flex flex-col gap-2">
                    {cands.length > 0 && (
                      <form action={matchLine.bind(null, id, l.id)} className="flex gap-1">
                        <Select name="entry_line" className="max-w-56 text-xs">{cands.map((c) => <option key={c.id} value={c.id}>{c.entry.number} · {dateFr(c.entry.entry_date)} · {c.entry.label.slice(0, 40)}</option>)}</Select>
                        <Submit variant="secondary" className="py-1">Rapprocher</Submit>
                      </form>
                    )}
                    <details><summary className="cursor-pointer text-xs text-primary">Comptabiliser cette opération</summary>
                      <form action={bookLine.bind(null, id, l.id)} className="mt-1 flex flex-wrap gap-1" data-comptabiliser>
                        <Select name="account" className="text-xs">{BOOK_ACCOUNTS.map(([k, v]) => <option key={k} value={k}>{k} · {v}</option>)}</Select>
                        <Input name="label" defaultValue={l.label} className="text-xs" />
                        <Submit className="py-1">Passer l&apos;écriture</Submit>
                      </form>
                    </details>
                  </div>
                )}
              </Td>
            </tr>
          );
        })}
      </Table>
      <Card title="Écritures de la période absentes du relevé" className="mt-6">
        <Table head={["Date", "Écriture", "Libellé", "Montant"]} empty="Aucune.">
          {free.filter((c) => c.entry.entry_date >= s.period_from && c.entry.entry_date <= s.period_to).map((c) => (
            <tr key={c.id} data-compta-seule>
              <Td>{dateFr(c.entry.entry_date)}</Td>
              <Td><Link className="text-primary" href={`/comptabilite/ecritures/${c.entry.id}`}>{c.entry.number}</Link></Td>
              <Td>{c.entry.label}</Td>
              <Td className="tabular-nums">{fcfa(c.debit - c.credit)}</Td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
