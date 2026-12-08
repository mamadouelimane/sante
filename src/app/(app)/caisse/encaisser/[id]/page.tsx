import Link from "next/link";
import { notFound } from "next/navigation";
import { Card, PageHeader, Table, Td } from "@/components/ui";
import { dateTimeFr, fcfa } from "@/lib/format";
import { PAY_METHOD } from "@/lib/labels";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Justificatif d’encaissement" };
type Allocation = { id: string; invoice_id: string; amount: number; invoices: { number: number } | null };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  await requireRole(["admin", "accueil", "caisse", "direction", "comptable"]);
  const { id } = await params;
  const db = await createClient();
  const [collection, payments] = await Promise.all([
    db.from("cashier_collections").select("id, patient_id, method, reference, created_at").eq("id", id).maybeSingle(),
    db.from("payments").select("id, invoice_id, amount, invoices(number)").eq("collection_id", id).order("invoice_id"),
  ]);
  if (collection.error || payments.error) throw new Error("Impossible de charger le justificatif.");
  if (!collection.data) notFound();
  const rows = (payments.data ?? []) as unknown as Allocation[];
  const { data: patient } = await db.from("patients").select("file_number, first_name, last_name").eq("id", collection.data.patient_id).maybeSingle();
  return (
    <>
      <PageHeader title="Justificatif d’encaissement" subtitle={dateTimeFr(collection.data.created_at)}
        actions={<Link href={`/caisse/encaisser?patient=${collection.data.patient_id}`} className="text-primary print:hidden">Retour au dossier financier</Link>} />
      <Card title={patient ? `${patient.first_name} ${patient.last_name} · ${patient.file_number}` : "Versement"}>
        <p className="mb-3 text-sm">Identifiant {collection.data.id} · {PAY_METHOD[collection.data.method] ?? collection.data.method}
          {collection.data.reference && ` · ${collection.data.reference}`}</p>
        <Table head={["Facture", "Versement affecté"]} empty="Aucun paiement affiché.">
          {rows.map((row) => <tr key={row.id}><Td><Link href={`/factures/${row.invoice_id}`} className="text-primary underline">{row.invoices?.number ?? row.invoice_id}</Link></Td>
            <Td>{fcfa(row.amount)}</Td></tr>)}
        </Table>
        <p className="mt-3 font-semibold">Total encaissé {fcfa(rows.reduce((sum, row) => sum + Number(row.amount), 0))}</p>
      </Card>
    </>
  );
}
