import Link from "next/link";
import { Button, Card, Field, Input, LinkButton, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { fcfa } from "@/lib/format";
import { ACCOUNTING, ACCOUNTING_VIEW } from "@/lib/types";
import { TIERS_KIND, period } from "@/lib/accounting";
import { AccountingNav, PeriodForm } from "../nav";
import { createTiers } from "../tiers-actions";

export const metadata = { title: "Comptes de tiers" };
type Row = { id: string; code: string; name: string; kind: string; collective_account: string | null; ouverture: number; debit: number; credit: number; solde: number };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(ACCOUNTING_VIEW);
  const sp = await searchParams;
  const { du, au } = period({ du: sp.du ?? `${new Date().getFullYear()}-01-01`, au: sp.au });
  const kind = TIERS_KIND[sp.type ?? ""] ? sp.type : "fournisseur";
  const supabase = await createClient();
  const { data } = await supabase.rpc("tiers_balance", { p_du: du, p_au: au, p_kind: kind });
  const q = (sp.q ?? "").trim().toLowerCase();
  let rows = ((data ?? []) as Row[]).filter((r) => !q || r.name.toLowerCase().includes(q) || r.code.toLowerCase().includes(q));
  if (sp.solde === "non_nul") rows = rows.filter((r) => Number(r.solde) !== 0);
  rows.sort((a, b) => Math.abs(Number(b.solde)) - Math.abs(Number(a.solde)) || a.name.localeCompare(b.name));
  const tot = (k: keyof Row) => rows.reduce((s, r) => s + Number(r[k]), 0);
  return (
    <>
      <PageHeader title="Comptes de tiers" subtitle="Comptes auxiliaires des patients, organismes, fournisseurs et personnel : balance des tiers et extrait de compte de chacun"
        actions={<LinkButton variant="secondary" href={`/comptabilite/editions?edition=balance_tiers&type=${kind}&du=${du}&au=${au}`}>Imprimer ou exporter</LinkButton>} />
      <AccountingNav current="/comptabilite/tiers" />
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="mb-3 flex flex-wrap gap-1 print:hidden" data-tiers-types>
        {Object.entries(TIERS_KIND).map(([k, v]) => <Link key={k} href={`/comptabilite/tiers?type=${k}&du=${du}&au=${au}`} className={`rounded-full px-3 py-1 text-sm font-semibold ${k === kind ? "bg-primary text-white" : "bg-primary-soft text-primary"}`}>{v}</Link>)}
      </div>
      <PeriodForm du={du} au={au} extra={<>
        <input type="hidden" name="type" value={kind} />
        <label className="flex flex-col gap-1 text-sm font-medium">Recherche<input name="q" defaultValue={sp.q ?? ""} placeholder="Nom ou code" className="rounded-lg border border-line px-3 py-2" /></label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="solde" value="non_nul" defaultChecked={sp.solde === "non_nul"} /> Soldes non nuls</label>
      </>} />
      <h2 className="mb-2 text-base font-semibold">Balance des tiers — {TIERS_KIND[kind]} ({rows.length})</h2>
      <Table head={["Code", "Tiers", "Compte", "Solde d'ouverture", "Débit", "Crédit", "Solde"]} empty="Aucun mouvement sur la période.">
        {rows.slice(0, 300).map((r) => (
          <tr key={r.id} data-tiers={r.name}>
            <Td className="font-mono text-xs">{r.code}</Td><Td><Link className="font-semibold text-primary" href={`/comptabilite/tiers/${r.id}?du=${du}&au=${au}`}>{r.name}</Link></Td>
            <Td className="text-sm">{r.collective_account}</Td><Td className="text-right tabular-nums">{fcfa(r.ouverture)}</Td>
            <Td className="text-right tabular-nums">{fcfa(r.debit)}</Td><Td className="text-right tabular-nums">{fcfa(r.credit)}</Td>
            <Td className="text-right font-semibold tabular-nums">{fcfa(r.solde)}</Td>
          </tr>))}
        {rows.length > 0 && <tr className="border-t-2 border-line font-semibold" data-tiers-total><Td /><Td>Total {rows.length > 300 ? "(300 premiers affichés)" : ""}</Td><Td /><Td className="text-right tabular-nums">{fcfa(tot("ouverture"))}</Td><Td className="text-right tabular-nums">{fcfa(tot("debit"))}</Td><Td className="text-right tabular-nums">{fcfa(tot("credit"))}</Td><Td className="text-right tabular-nums">{fcfa(tot("solde"))}</Td></tr>}
      </Table>
      {can(staff, ACCOUNTING) && (
        <Card title="Nouveau tiers" className="mt-6">
          <form action={createTiers} className="grid gap-3 sm:grid-cols-3" data-form-tiers>
            <Field label="Nom ou raison sociale"><Input name="name" required /></Field>
            <Field label="Type"><Select name="kind" defaultValue={kind}>{Object.entries(TIERS_KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            <Field label="NINEA"><Input name="ninea" /></Field>
            <Field label="Téléphone"><Input name="phone" /></Field>
            <Field label="E-mail"><Input name="email" type="email" /></Field>
            <Field label="Délai de paiement (jours)"><Input name="payment_terms_days" inputMode="numeric" defaultValue="30" /></Field>
            <Field label="Adresse" className="sm:col-span-2"><Input name="address" /></Field>
            <div className="flex items-end"><Button>Créer le tiers</Button></div>
          </form>
          <p className="mt-2 text-xs text-muted">Le code (F, C, O, E, P…) et le compte collectif (401, 4111, 4112, 4113, 421) sont attribués selon le type. Les fiches des patients, organismes et fournisseurs sont aussi créées automatiquement à la comptabilisation.</p>
        </Card>)}
    </>
  );
}
