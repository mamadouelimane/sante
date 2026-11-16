import Link from "next/link";
import { Button, Card, Field, Input, Notice, PageHeader, Table, Td } from "@/components/ui";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { ACCOUNTING, ACCOUNTING_VIEW } from "@/lib/types";
import { CLASSES } from "@/lib/accounting";
import { AccountingNav } from "../nav";
import { addAccount } from "../actions";

export const metadata = { title: "Plan comptable" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(ACCOUNTING_VIEW);
  const sp = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase.from("accounts").select("number, label").order("number");
  const rows = data ?? [];
  return (
    <>
      <PageHeader title="Plan comptable" subtitle={`SYSCOHADA révisé, adapté à un établissement de santé · ${rows.length} comptes`} />
      <AccountingNav current="/comptabilite/plan" />
      {sp.ok && <Notice tone="ok">Compte {sp.ok} ajouté.</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Table head={["Compte", "Intitulé"]} empty="Le plan comptable sera installé à la première génération d'écritures.">
            {Object.keys(CLASSES).flatMap((k) => {
              const rs = rows.filter((r) => r.number[0] === k);
              return rs.length ? [<tr key={k} className="bg-bg"><Td colSpan={2} className="font-bold">Classe {k} — {CLASSES[k]}</Td></tr>,
                ...rs.map((r) => <tr key={r.number} data-account={r.number}><Td><Link className="font-mono font-semibold text-primary" href={`/comptabilite/grand-livre?compte=${r.number}`}>{r.number}</Link></Td><Td>{r.label}</Td></tr>)] : [];
            })}
          </Table>
        </div>
        {can(staff, ACCOUNTING) && (
          <Card title="Ajouter un compte">
            <form action={addAccount} className="grid gap-3">
              <Field label="Numéro" hint="2 à 8 chiffres ; le premier chiffre donne la classe"><Input name="number" inputMode="numeric" required /></Field>
              <Field label="Intitulé"><Input name="label" required /></Field>
              <Button data-add-account>Ajouter</Button>
            </form>
          </Card>)}
      </div>
    </>
  );
}
