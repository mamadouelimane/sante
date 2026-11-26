import Link from "next/link";
import { Card, Field, Input, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fcfa } from "@/lib/format";
import { ACCOUNTING_VIEW } from "@/lib/types";
import { AccountingNav } from "../nav";
import { importStatement } from "../rapprochement-actions";

export const metadata = { title: "Rapprochement bancaire" };
export const dynamic = "force-dynamic";
const TREASURY: Record<string, string> = { "521": "Banque", "5215": "Wave", "5216": "Orange Money" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(ACCOUNTING_VIEW);
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: sts } = await supabase.from("bank_statements").select("id, account, label, period_from, period_to, closing_balance, created_at, lines:bank_lines(id, matched_line_id)").order("period_to", { ascending: false }).limit(60);
  type S = { id: string; account: string; label: string; period_from: string; period_to: string; closing_balance: number; lines: { id: string; matched_line_id: string | null }[] };
  return (
    <>
      <PageHeader title="Rapprochement bancaire" subtitle="Relevés de banque, Wave et Orange Money comparés à la comptabilité, opération par opération" />
      <AccountingNav current="/comptabilite/rapprochement" />
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Table head={["Compte", "Relevé", "Période", "Solde final", "Rapprochées", ""]} empty="Aucun relevé importé.">
            {((sts ?? []) as S[]).map((s) => {
              const done = s.lines.filter((l) => l.matched_line_id).length;
              return (
                <tr key={s.id} data-releve={s.label}>
                  <Td>{TREASURY[s.account]} <span className="font-mono text-xs text-muted">{s.account}</span></Td>
                  <Td><Link className="text-primary" href={`/comptabilite/rapprochement/${s.id}`}>{s.label}</Link></Td>
                  <Td>{dateFr(s.period_from)} → {dateFr(s.period_to)}</Td>
                  <Td className="tabular-nums">{fcfa(s.closing_balance)}</Td>
                  <Td className={done === s.lines.length ? "text-ok" : "text-warn"}>{done} / {s.lines.length}</Td>
                  <Td><Link className="text-sm text-primary" href={`/comptabilite/rapprochement/${s.id}`}>Ouvrir</Link></Td>
                </tr>
              );
            })}
          </Table>
        </div>
        {["admin", "comptable"].includes(staff.role) && (
          <Card title="Importer un relevé" className="h-fit">
            <form action={importStatement} className="flex flex-col gap-3" data-import-releve>
              <Field label="Compte"><Select name="account" defaultValue="521">{Object.entries(TREASURY).map(([k, v]) => <option key={k} value={k}>{v} ({k})</option>)}</Select></Field>
              <Field label="Intitulé"><Input name="label" placeholder="CBAO novembre 2026" /></Field>
              <Field label="Fichier CSV" hint="Colonnes : date ; libellé ; référence (facultative) ; montant signé — ou débit et crédit. Export de la banque ou de l'espace marchand Wave / Orange Money."><Input type="file" name="file" accept=".csv,text/csv,text/plain" required /></Field>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Solde initial"><Input name="opening_balance" inputMode="numeric" defaultValue="0" /></Field>
                <Field label="Solde final"><Input name="closing_balance" inputMode="numeric" required /></Field>
              </div>
              <Submit>Importer et rapprocher</Submit>
            </form>
          </Card>
        )}
      </div>
    </>
  );
}
