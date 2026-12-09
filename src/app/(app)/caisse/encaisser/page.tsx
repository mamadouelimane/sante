import { randomUUID } from "node:crypto";
import Link from "next/link";
import { Card, Field, Input, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { fcfa } from "@/lib/format";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { collectInvoices } from "./actions";

export const metadata = { title: "Encaissement hospitalier" };
type Invoice = { id: string; number: number; total: number; paid: number; payer_amount: number; admission_id: string | null };

export default async function Page({ searchParams }: { searchParams: Promise<{ q?: string; patient?: string; erreur?: string }> }) {
  await requireRole(["admin", "accueil", "caisse"]);
  const sp = await searchParams;
  const q = sp.q?.trim().slice(0, 80) ?? "";
  const db = await createClient();
  const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
  const patient = uuid.test(sp.patient ?? "") ? sp.patient : undefined;
  const [found, person, invoices] = await Promise.all([
    q ? db.from("patients").select("id, file_number, first_name, last_name").ilike("file_number", q.replace(/[%_\\]/g, "\\$&")).limit(20)
      : Promise.resolve({ data: [], error: null }),
    patient ? db.from("patients").select("id, file_number, first_name, last_name").eq("id", patient).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    patient ? db.from("invoices").select("id, number, total, paid, payer_amount, admission_id").eq("patient_id", patient)
      .in("status", ["impayee", "partielle"]).order("number", { ascending: false }).limit(50)
      : Promise.resolve({ data: [], error: null }),
  ]);
  const due = ((invoices.data ?? []) as Invoice[]).map((invoice) => ({
    ...invoice, remaining: Number(invoice.total) - Number(invoice.payer_amount) - Number(invoice.paid),
  })).filter((invoice) => invoice.remaining > 0);

  return (
    <>
      <PageHeader title="Encaissement hospitalier" subtitle="Affecter un versement aux factures d’un même patient"
        actions={<Link href="/caisse" className="text-primary">Ma session de caisse</Link>} />
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      {[found, person, invoices].some((result) => result.error) && <Notice tone="danger">Impossible de charger le dossier financier.</Notice>}
      <div className="grid gap-5">
        <Card title="Rechercher un dossier">
          <form className="flex items-end gap-3">
            <Field label="Numéro de dossier"><Input name="q" required defaultValue={q} maxLength={80} /></Field>
            <Submit>Rechercher</Submit>
          </form>
          {(found.data ?? []).map((row) => <Link key={row.id} className="mt-3 block text-primary underline"
            href={`/caisse/encaisser?patient=${row.id}`}>{row.file_number} · {row.first_name} {row.last_name}</Link>)}
          {q && !found.error && !found.data?.length && <p className="mt-3 text-sm text-muted">Aucun dossier trouvé.</p>}
        </Card>
        {person.data && <Card title={`${person.data.first_name} ${person.data.last_name} · ${person.data.file_number}`}>
          <form action={collectInvoices.bind(null, person.data.id, randomUUID())} className="grid gap-4">
            <Table head={["Facture", "Parcours", "Part organisme", "Déjà encaissé", "Reste patient", "Montant à régler"]} empty="Aucune facture exigible affichée.">
              {due.map((invoice) => <tr key={invoice.id}>
                <Td><Link href={`/factures/${invoice.id}`} className="text-primary underline">{invoice.number}</Link></Td>
                <Td>{invoice.admission_id ? "Hospitalisation" : "Hors séjour"}</Td><Td>{fcfa(invoice.payer_amount)}</Td>
                <Td>{fcfa(invoice.paid)}</Td><Td>{fcfa(invoice.remaining)}</Td>
                <Td><Input aria-label={`Montant de la facture ${invoice.number}`} name={`invoice_${invoice.id}`} type="number" min={0} max={invoice.remaining} step={1} /></Td>
              </tr>)}
            </Table>
            {!!due.length && <div className="flex flex-wrap items-end gap-3">
              <Field label="Moyen de paiement"><Select name="method"><option value="especes">Espèces</option><option value="carte">Carte</option><option value="autre">Autre</option></Select></Field>
              <Field label="Référence"><Input name="reference" maxLength={120} /></Field>
              <Submit>Valider le versement</Submit>
            </div>}
          </form>
          <p className="mt-3 text-sm text-muted">Les confirmations Wave et Orange Money restent disponibles dans le parcours de paiement de chaque facture.</p>
        </Card>}
      </div>
    </>
  );
}
