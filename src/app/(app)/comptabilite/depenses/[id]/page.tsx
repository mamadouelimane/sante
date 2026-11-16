import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Button, Card, Field, Input, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fcfa, todayISO } from "@/lib/format";
import { ACCOUNTING, ACCOUNTING_VIEW } from "@/lib/types";
import { EXPENSE_STATUS, PAY_METHOD } from "@/lib/accounting";
import { AccountingNav } from "../../nav";
import { cancelExpense, payExpense } from "../../actions";

export const metadata = { title: "Dépense" };
const OK: Record<string, string> = { enregistree: "Dépense enregistrée.", payee: "Paiement enregistré.", annulee: "Dépense annulée." };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(ACCOUNTING_VIEW);
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: x } = await supabase.from("expenses")
    .select("id, number, label, reference, expense_date, due_date, amount, paid, status, account, supplier:suppliers(name, ninea, phone), department:departments(code, name), expense_payments(id, amount, method, reference, paid_on)")
    .eq("id", id).maybeSingle();
  if (!x) notFound();
  const { data: entries } = await supabase.from("journal_entries").select("id, number, label").in("source_id", [x.id, ...((x.expense_payments ?? []) as { id: string }[]).map((p) => p.id)]);
  const sup = x.supplier as unknown as { name: string; ninea: string | null; phone: string | null } | null;
  const dep = x.department as unknown as { code: string | null; name: string } | null;
  const rest = Number(x.amount) - Number(x.paid);
  const editor = can(staff, ACCOUNTING);
  return (
    <>
      <PageHeader title={`Dépense ${x.number}`} subtitle={`${sup?.name} · ${x.label}`} />
      <AccountingNav current="/comptabilite/depenses" />
      {sp.ok && <Notice tone="ok">{OK[sp.ok] ?? "Enregistré."}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <dl className="grid gap-2 text-sm sm:grid-cols-2">
            <div><dt className="text-muted">Fournisseur</dt><dd className="font-semibold">{sup?.name}{sup?.ninea && <span className="text-muted"> · NINEA {sup.ninea}</span>}</dd></div>
            <div><dt className="text-muted">Facture du fournisseur</dt><dd>{x.reference ?? "—"}</dd></div>
            <div><dt className="text-muted">Date · échéance</dt><dd>{dateFr(x.expense_date)} · {x.due_date ? dateFr(x.due_date) : "—"}</dd></div>
            <div><dt className="text-muted">Imputation</dt><dd><span className="font-mono">{x.account}</span> · {dep ? `${dep.code ?? ""} ${dep.name}` : "charges communes"}</dd></div>
            <div><dt className="text-muted">Montant</dt><dd className="text-lg font-bold">{fcfa(x.amount)}</dd></div>
            <div><dt className="text-muted">Reste dû</dt><dd className="text-lg font-bold" data-rest={rest}>{fcfa(rest)}</dd></div>
            <div><dt className="text-muted">État</dt><dd><Badge tone={EXPENSE_STATUS[x.status]?.tone}>{EXPENSE_STATUS[x.status]?.label}</Badge></dd></div>
            <div><dt className="text-muted">Écritures</dt><dd>{(entries ?? []).length ? (entries ?? []).map((e) => <Link key={e.id} className="mr-2 text-primary" href={`/comptabilite/ecritures/${e.id}`}>{e.number}</Link>) : "pas encore comptabilisée"}</dd></div>
          </dl>
          <h3 className="mb-2 mt-6 font-bold">Paiements</h3>
          <Table head={["Date", "Moyen", "Référence", "Montant"]} empty="Aucun paiement.">
            {((x.expense_payments ?? []) as { id: string; amount: number; method: string; reference: string | null; paid_on: string }[]).map((p) => (
              <tr key={p.id}><Td>{dateFr(p.paid_on)}</Td><Td>{PAY_METHOD[p.method]}</Td><Td>{p.reference ?? "—"}</Td><Td className="tabular-nums">{fcfa(p.amount)}</Td></tr>))}
          </Table>
        </Card>
        {editor && x.status !== "annulee" && (
          <div className="space-y-6">
            {rest > 0 && (
              <Card title="Enregistrer un paiement">
                <form action={payExpense.bind(null, x.id)} className="grid gap-3">
                  <Field label="Montant (FCFA)"><Input name="amount" inputMode="numeric" defaultValue={rest} required /></Field>
                  <Field label="Moyen"><Select name="method" defaultValue="banque">{Object.entries(PAY_METHOD).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
                  <Field label="Référence (chèque, virement…)"><Input name="reference" /></Field>
                  <Field label="Date"><Input type="date" name="paid_on" defaultValue={todayISO()} /></Field>
                  <Button data-pay>Enregistrer le paiement</Button>
                </form>
              </Card>)}
            {Number(x.paid) === 0 && (
              <form action={cancelExpense.bind(null, x.id)}><Button variant="danger" className="w-full">Annuler cette dépense</Button></form>)}
          </div>)}
      </div>
    </>
  );
}
