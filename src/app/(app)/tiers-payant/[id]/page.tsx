import Link from "next/link";
import { notFound } from "next/navigation";
import { PrintButton } from "@/components/print-button";
import { PrintHeader } from "@/components/print-header";
import { Badge, Card, Field, Input, Notice, PageHeader } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr, fcfa, fullName } from "@/lib/format";
import { BATCH_STATUS } from "@/lib/labels";
import { markSent, settleBatch } from "../actions";

export const metadata = { title: "Bordereau" };
const OK: Record<string, string> = { cree: "Bordereau créé : imprimez-le ou exportez-le pour l'organisme.", envoye: "Bordereau marqué comme envoyé.", regle: "Règlement enregistré." };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const staff = await requireRole(["admin", "caisse", "direction", "comptable"]);
  const supabase = await createClient();
  const { data: b } = await supabase.from("claim_batches").select("*, payer:payers(name, rate)").eq("id", id).maybeSingle();
  if (!b) notFound();
  const { data: invs } = await supabase.from("invoices")
    .select("id, number, issued_at, total, payer_amount, coverage_rate, payer_status, free_care_proof, patient:patients(first_name, last_name, file_number, member_number, nin)")
    .eq("batch_id", id).order("number");
  type I = { id: string; number: number; issued_at: string; total: number; payer_amount: number; coverage_rate: number; payer_status: string; free_care_proof: string | null; patient: { first_name: string; last_name: string; file_number: string; member_number: string | null; nin: string | null } };
  const list = (invs ?? []) as unknown as I[];
  const payer = b.payer as { name: string; rate: number };
  const write = can(staff, ["admin", "caisse"]);

  return (
    <>
      <div className="no-print">
        <PageHeader title={`Bordereau n° ${b.number} — ${payer.name}`} subtitle={`Créé le ${dateTimeFr(b.created_at)} · ${list.length} facture(s) · ${fcfa(b.total)}`}
          actions={<><Badge tone={BATCH_STATUS[b.status]?.tone}>{BATCH_STATUS[b.status]?.label}</Badge><PrintButton /><Link className="text-sm text-primary" href="/tiers-payant">← Tiers payant</Link></>} />
        {sp.ok && <Notice tone="ok">{OK[sp.ok]}{sp.ecartees ? ` ${sp.ecartees} facture(s) écartée(s) restent à transmettre après correction.` : ""}</Notice>}
        {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      </div>
      <article className="print-area mb-6 rounded-xl border border-line bg-white p-8 text-sm">
        <PrintHeader clinic={staff.clinic} title={`BORDEREAU DE TRANSMISSION N° ${b.number}`} />
        <p className="mb-4">Organisme : <b>{payer.name}</b> · Date : {dateFr(b.sent_at ?? b.created_at)}</p>
        <table className="w-full border-collapse text-left">
          <thead><tr className="border-b border-line text-xs uppercase text-muted">
            <th className="py-2">Facture</th><th>Date</th><th>Bénéficiaire</th><th>N° adhérent / NIN</th><th className="text-right">Total</th><th className="text-right">Taux</th><th className="text-right">Part organisme</th><th className="no-print">{b.settled_at ? "" : "Rejet"}</th>
          </tr></thead>
          <tbody>
            {list.map((i) => (
              <tr key={i.id} className="border-b border-line">
                <td className="py-2"><Link className="text-primary" href={`/factures/${i.id}`}>{String(i.number).padStart(5, "0")}</Link></td>
                <td>{dateFr(i.issued_at)}</td><td>{fullName(i.patient)}<div className="text-xs text-muted">{i.patient.file_number}</div></td>
                <td>{i.patient.member_number ?? i.patient.nin ?? "—"}{i.free_care_proof && <div className="text-xs text-muted">Justificatif : {i.free_care_proof}</div>}</td>
                <td className="text-right tabular-nums">{fcfa(i.total)}</td><td className="text-right">{i.coverage_rate} %</td>
                <td className="text-right font-semibold tabular-nums">{fcfa(i.payer_amount)}</td>
                <td className="no-print pl-3">{!b.settled_at && write && <input type="checkbox" name="rejected" value={i.id} form="settle" aria-label={`Rejeter ${i.number}`} />}</td>
              </tr>
            ))}
          </tbody>
          <tfoot><tr><td colSpan={6} className="py-2 text-right font-bold">Total demandé</td><td className="text-right font-bold tabular-nums">{fcfa(b.total)}</td><td /></tr></tfoot>
        </table>
        {b.settled_at && <p className="mt-4">Réglé le {dateFr(b.settled_at)} : <b>{fcfa(b.paid_amount)}</b>{b.payment_reference ? ` (réf. ${b.payment_reference})` : ""}</p>}
        <div className="mt-12 grid grid-cols-2 text-center text-muted"><span>Le responsable de la facturation</span><span>Visa de l&apos;organisme</span></div>
      </article>
      {write && !b.settled_at && (
        <div className="no-print grid gap-6 md:grid-cols-2">
          {b.status === "preparee" && <Card title="Envoi"><form action={markSent.bind(null, id)}><Submit variant="secondary">Marquer comme envoyé à l&apos;organisme</Submit></form></Card>}
          <Card title="Règlement reçu">
            <form id="settle" action={settleBatch.bind(null, id)} className="flex flex-col gap-3">
              <p className="text-xs text-muted">Cochez dans le tableau les factures rejetées par l&apos;organisme.</p>
              <Field label="Montant reçu (FCFA)" hint="Vide = total des factures acceptées"><Input name="amount" type="number" min={0} /></Field>
              <Field label="Référence du virement"><Input name="reference" /></Field>
              <Field label="Motif du rejet (si factures rejetées)"><Input name="reason" placeholder="Droits expirés, acte non couvert…" /></Field>
              <Submit>Enregistrer le règlement</Submit>
            </form>
          </Card>
        </div>
      )}
    </>
  );
}
