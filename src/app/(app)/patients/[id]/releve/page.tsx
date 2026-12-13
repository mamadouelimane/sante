import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Button, Notice, PageHeader, Stat, Table, Td } from "@/components/ui";
import { PrintButton } from "@/components/print-button";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fcfa, fullName } from "@/lib/format";
import { BILLING } from "@/lib/types";
import { INVOICE_STATUS } from "@/lib/labels";
import { sendStatement } from "./actions";

export const metadata = { title: "Relevé de compte" };
type I = { id: string; number: number; issued_at: string; total: number; payer_amount: number; patient_amount: number; paid: number; status: string; payer: { name: string } | null; plans: { status: string }[] };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole([...BILLING, "direction", "comptable"]);
  const canOpenInvoice = can(staff, BILLING);
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: p } = await supabase.from("patients").select("id, first_name, last_name, file_number, phone").eq("id", id).maybeSingle();
  if (!p) notFound();
  const [{ data: inv }, { data: deps }] = await Promise.all([
    supabase.from("invoices").select("id, number, issued_at, total, payer_amount, patient_amount, paid, status, payer:payers(name), plans:payment_plans(status)").eq("patient_id", id).neq("status", "annulee").order("issued_at", { ascending: false }).limit(200),
    supabase.from("patient_deposits").select("amount, applied, refunded").eq("patient_id", id).eq("status", "disponible"),
  ]);
  const list = (inv ?? []) as unknown as I[];
  const due = list.reduce((s, i) => s + Math.max(i.patient_amount - i.paid, 0), 0);
  const paid = list.reduce((s, i) => s + i.paid, 0);
  const payers = list.reduce((s, i) => s + i.payer_amount, 0);
  const avail = (deps ?? []).reduce((s, d) => s + d.amount - d.applied - d.refunded, 0);
  return (
    <>
      <PageHeader title="Relevé de compte" subtitle={`${fullName(p)} · ${p.file_number}`}
        actions={<><PrintButton /><Link className="text-sm text-primary" href={`/patients/${id}`}>Dossier patient</Link></>} />
      {sp.ok && <Notice tone="ok">Relevé envoyé : le message part dans la prochaine minute (Rendez-vous › Rappels pour le suivi).</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="mb-6 grid gap-4 sm:grid-cols-4">
        <Stat label="Reste à payer" value={<span className={due ? "text-danger" : "text-ok"} data-due={due}>{fcfa(due)}</span>} />
        <Stat label="Déjà réglé par le patient" value={fcfa(paid)} />
        <Stat label="Pris en charge par les organismes" value={fcfa(payers)} />
        <Stat label="Avances disponibles" value={fcfa(avail)} />
      </div>
      <form action={sendStatement.bind(null, id)} className="mb-4 print:hidden"><Button variant="secondary">Envoyer le relevé par SMS / WhatsApp</Button></form>
      <Table head={["Facture", "Date", "Total", "Organisme", "Part patient", "Payé", "Reste", "État"]} empty="Aucune facture.">
        {list.map((i) => (
          <tr key={i.id} data-releve={i.number}>
            <Td>{canOpenInvoice ? <Link className="text-primary" href={`/factures/${i.id}`}>{String(i.number).padStart(5, "0")}</Link> : String(i.number).padStart(5, "0")}</Td>
            <Td>{dateFr(i.issued_at)}</Td><Td className="tabular-nums">{fcfa(i.total)}</Td>
            <Td className="text-sm">{i.payer ? `${i.payer.name} · ${fcfa(i.payer_amount)}` : "—"}</Td>
            <Td className="tabular-nums">{fcfa(i.patient_amount)}</Td><Td className="tabular-nums">{fcfa(i.paid)}</Td>
            <Td className="tabular-nums font-semibold">{fcfa(Math.max(i.patient_amount - i.paid, 0))}</Td>
            <Td><Badge tone={INVOICE_STATUS[i.status]?.tone}>{INVOICE_STATUS[i.status]?.label}</Badge>{i.plans.some((x) => x.status === "actif") && <div className="text-xs text-muted">échéancier en cours</div>}</Td>
          </tr>))}
      </Table>
    </>
  );
}
