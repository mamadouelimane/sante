import Link from "next/link";
import { Badge, Button, Card, Field, Input, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fcfa, todayISO } from "@/lib/format";
import { ACCOUNTING, ACCOUNTING_VIEW } from "@/lib/types";
import { EXPENSE_ACCOUNTS, EXPENSE_STATUS, period } from "@/lib/accounting";
import { AccountingNav, PeriodForm } from "../nav";
import { addSupplier, createExpense } from "../actions";

export const metadata = { title: "Dépenses" };
type X = { id: string; number: string; label: string; reference: string | null; expense_date: string; due_date: string | null; amount: number; paid: number; status: string; account: string;
  supplier: { name: string } | null; department: { code: string | null; name: string } | null };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(ACCOUNTING_VIEW);
  const sp = await searchParams;
  const { du, au } = period({ du: sp.du ?? `${todayISO().slice(0, 4)}-01-01`, au: sp.au });
  const supabase = await createClient();
  const [{ data }, { data: sups }, { data: accs }, { data: deps }] = await Promise.all([
    supabase.from("expenses").select("id, number, label, reference, expense_date, due_date, amount, paid, status, account, supplier:suppliers(name), department:departments(code, name)")
      .gte("expense_date", du).lte("expense_date", au).order("expense_date", { ascending: false }).limit(500),
    supabase.from("suppliers").select("id, name").order("name"),
    supabase.from("accounts").select("number, label").in("number", EXPENSE_ACCOUNTS).order("number"),
    supabase.from("departments").select("id, code, name").order("sort").order("name"),
  ]);
  const rows = (data ?? []) as unknown as X[];
  const live = rows.filter((x) => x.status !== "annulee");
  const editor = can(staff, ACCOUNTING);
  return (
    <>
      <PageHeader title="Dépenses et fournisseurs" subtitle="Factures fournisseurs, imputation par nature et par service, paiements" />
      <AccountingNav current="/comptabilite/depenses" />
      {sp.ok && <Notice tone="ok">{sp.ok === "fournisseur" ? "Fournisseur ajouté." : "Enregistré."}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <PeriodForm du={du} au={au} />
      <p className="mb-3 text-sm text-muted">{live.length} dépense(s) · {fcfa(live.reduce((s, x) => s + Number(x.amount), 0))} · reste à payer {fcfa(live.reduce((s, x) => s + Number(x.amount) - Number(x.paid), 0))}</p>
      <Table head={["N°", "Date", "Fournisseur", "Libellé", "Compte", "Service", "Montant", "Reste dû", "État"]} empty="Aucune dépense sur la période.">
        {rows.map((x) => (
          <tr key={x.id}>
            <Td><Link className="font-semibold text-primary" href={`/comptabilite/depenses/${x.id}`}>{x.number}</Link></Td>
            <Td>{dateFr(x.expense_date)}</Td><Td>{x.supplier?.name}</Td>
            <Td className="text-sm">{x.label}{x.reference && <div className="text-xs text-muted">Facture {x.reference}</div>}</Td>
            <Td className="font-mono">{x.account}</Td><Td className="text-sm">{x.department?.code ?? x.department?.name ?? "—"}</Td>
            <Td className="tabular-nums">{fcfa(x.amount)}</Td><Td className="tabular-nums">{x.status === "annulee" ? "—" : fcfa(Number(x.amount) - Number(x.paid))}</Td>
            <Td><Badge tone={EXPENSE_STATUS[x.status]?.tone}>{EXPENSE_STATUS[x.status]?.label}</Badge></Td>
          </tr>))}
      </Table>
      {editor && (
        <div className="mt-8 grid gap-6 lg:grid-cols-3" id="nouvelle">
          <Card title="Nouvelle dépense" className="lg:col-span-2">
            {(sups ?? []).length === 0 ? <p className="text-sm text-muted">Ajoutez d’abord un fournisseur.</p> : (
              <form action={createExpense} className="grid gap-4 sm:grid-cols-2">
                <Field label="Fournisseur"><Select name="supplier_id" required defaultValue="">{[<option key="" value="" disabled>Choisir…</option>, ...(sups ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)]}</Select></Field>
                <Field label="N° de la facture du fournisseur"><Input name="reference" /></Field>
                <Field label="Nature (compte)"><Select name="account" required defaultValue="">{[<option key="" value="" disabled>Choisir…</option>, ...(accs ?? []).map((a) => <option key={a.number} value={a.number}>{a.number} — {a.label}</option>)]}</Select></Field>
                <Field label="Service concerné" hint="Pour le compte de résultat par service"><Select name="department_id" defaultValue=""><option value="">Charges communes</option>{(deps ?? []).map((d) => <option key={d.id} value={d.id}>{d.code ? `${d.code} — ` : ""}{d.name}</option>)}</Select></Field>
                <Field label="Libellé" className="sm:col-span-2"><Input name="label" required placeholder="Ex. Électricité octobre" /></Field>
                <Field label="Montant TTC (FCFA)"><Input name="amount" inputMode="numeric" required /></Field>
                <Field label="Date de la facture"><Input type="date" name="expense_date" defaultValue={todayISO()} /></Field>
                <Field label="Échéance"><Input type="date" name="due_date" /></Field>
                <div className="flex items-end"><Button data-save-expense>Enregistrer la dépense</Button></div>
              </form>)}
          </Card>
          <Card title="Ajouter un fournisseur">
            <form action={addSupplier} className="grid gap-3">
              <Field label="Raison sociale"><Input name="name" required /></Field>
              <Field label="NINEA"><Input name="ninea" /></Field>
              <Field label="Téléphone"><Input name="phone" /></Field>
              <Field label="Courriel"><Input name="email" type="email" /></Field>
              <Field label="Adresse"><Input name="address" /></Field>
              <Button variant="secondary" data-save-supplier>Ajouter</Button>
            </form>
          </Card>
        </div>)}
    </>
  );
}
