import Link from "next/link";
import { Badge, Button, Input, LinkButton, PageHeader, Select, Table, Td } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fcfa, fullName } from "@/lib/format";
import { INVOICE_STATUS } from "@/lib/labels";
import { BILLING } from "@/lib/types";

export const metadata = { title: "Facturation" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(BILLING);
  const sp = await searchParams;
  const supabase = await createClient();
  const statut = sp.statut ?? "";
  let query = supabase.from("invoices")
    .select("id, number, issued_at, total, paid, patient_amount, payer_amount, status, patient:patients(id, first_name, last_name, file_number)")
    .order("number", { ascending: false }).limit(100);
  if (statut === "a-solder") query = query.in("status", ["impayee", "partielle"]);
  else if (statut) query = query.eq("status", statut);
  if (sp.du) query = query.gte("issued_at", `${sp.du}T00:00:00Z`);
  if (sp.au) query = query.lte("issued_at", `${sp.au}T23:59:59Z`);
  const { data } = await query;
  type I = { id: string; number: number; issued_at: string; total: number; paid: number; patient_amount: number; payer_amount: number; status: string; patient: { id: string; first_name: string; last_name: string; file_number: string } | null };
  const list = (data ?? []) as unknown as I[];
  const due = list.filter((i) => i.status !== "annulee").reduce((s, i) => s + (i.patient_amount - i.paid), 0);

  return (
    <>
      <PageHeader title="Facturation" subtitle={`Reste à encaisser sur cette liste : ${fcfa(due)}`} actions={<><LinkButton variant="secondary" href="/factures/a-facturer">À facturer</LinkButton><LinkButton variant="secondary" href="/factures/sejours">Facturer un séjour</LinkButton><LinkButton href="/factures/nouvelle">+ Nouvelle facture</LinkButton></>} />
      <form className="mb-4 flex flex-wrap gap-2">
        <Select name="statut" defaultValue={statut} className="w-auto" aria-label="Statut de la facture">
          <option value="">Tous les statuts</option>
          <option value="a-solder">À solder</option>
          {Object.entries(INVOICE_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </Select>
        <Input type="date" name="du" defaultValue={sp.du ?? ""} className="w-auto" aria-label="Du" />
        <Input type="date" name="au" defaultValue={sp.au ?? ""} className="w-auto" aria-label="Au" />
        <Button variant="secondary" type="submit">Filtrer</Button>
      </form>
      <Table head={["N°", "Date", "Patient", "Total", "Part organisme", "Payé", "Reste patient", "Statut"]} empty="Aucune facture.">
        {list.map((i) => (
          <tr key={i.id} className="hover:bg-bg/60">
            <Td><Link className="font-semibold text-primary" href={`/factures/${i.id}`}>{String(i.number).padStart(5, "0")}</Link></Td>
            <Td>{dateFr(i.issued_at)}</Td>
            <Td>{fullName(i.patient)}</Td>
            <Td className="tabular-nums">{fcfa(i.total)}</Td>
            <Td className="tabular-nums text-muted">{i.payer_amount ? fcfa(i.payer_amount) : "—"}</Td>
            <Td className="tabular-nums">{fcfa(i.paid)}</Td>
            <Td className="tabular-nums font-semibold">{i.status === "annulee" ? "—" : fcfa(i.patient_amount - i.paid)}</Td>
            <Td><Badge tone={INVOICE_STATUS[i.status]?.tone}>{INVOICE_STATUS[i.status]?.label}</Badge></Td>
          </tr>
        ))}
      </Table>
    </>
  );
}
