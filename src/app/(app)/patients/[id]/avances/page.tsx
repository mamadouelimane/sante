import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, Field, Input, Notice, PageHeader, Select, Stat, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { PrintButton } from "@/components/print-button";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr, fcfa, fullName } from "@/lib/format";
import { DEPOSIT_KIND, PAY_METHOD } from "@/lib/labels";
import { applyDeposit, receiveDeposit, refundDeposit } from "./actions";

export const metadata = { title: "Avances et avoirs" };
const CASH = Object.entries(PAY_METHOD).filter(([k]) => k !== "assurance");

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "caisse", "accueil", "direction", "comptable"]);
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: p } = await supabase.from("patients").select("id, first_name, last_name, file_number").eq("id", id).maybeSingle();
  if (!p) notFound();
  const [{ data: deps }, { data: invoices }, { data: adm }, { data: notes }] = await Promise.all([
    supabase.from("patient_deposits").select("id, number, kind, amount, method, reference, applied, refunded, status, received_at, notes, admission_id, receiver:profiles!patient_deposits_received_by_fkey(full_name), refunds:deposit_refunds(amount, method, refunded_at)").eq("patient_id", id).order("received_at", { ascending: false }),
    supabase.from("invoices").select("id, number, issued_at, patient_amount, paid, status").eq("patient_id", id).neq("status", "annulee").order("issued_at", { ascending: false }).limit(50),
    supabase.from("admissions").select("id, number, admitted_at").eq("patient_id", id).eq("status", "en_cours").maybeSingle(),
    supabase.from("credit_notes").select("id, number, amount, reason, settled, credited, created_at, invoice:invoices!inner(id, number, patient_id)").eq("invoice.patient_id", id).order("created_at", { ascending: false }),
  ]);
  type D = { id: string; number: number; kind: string; amount: number; method: string | null; reference: string | null; applied: number; refunded: number; status: string; received_at: string; notes: string | null; admission_id: string | null; receiver: { full_name: string } | null; refunds: { amount: number; method: string; refunded_at: string }[] };
  const list = (deps ?? []) as unknown as D[];
  const avail = (d: D) => d.amount - d.applied - d.refunded;
  const unpaid = (invoices ?? []).filter((i) => i.patient_amount - i.paid > 0);
  const write = can(staff, ["admin", "caisse"]);
  const here = `/patients/${id}/avances`;
  const printed = sp.avance ? list.find((d) => d.id === sp.avance) : null;
  const OK: Record<string, string> = { recue: "Avance encaissée.", imputee: `${fcfa(Number(sp.montant ?? 0))} imputé(s) sur la facture.`, remboursee: "Remboursement enregistré." };

  return (
    <>
      <div className="no-print">
        <PageHeader title="Cautions, provisions et avoirs" subtitle={`${fullName(p)} · ${p.file_number}`} actions={<Link className="text-sm text-primary" href={`/patients/${id}`}>Dossier patient</Link>} />
        {sp.ok && <Notice tone="ok">{OK[sp.ok] ?? "Enregistré."}</Notice>}
        {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
        <div className="mb-6 grid gap-4 sm:grid-cols-3" data-soldes>
          <Stat label="Avances disponibles" value={fcfa(list.reduce((s, d) => s + avail(d), 0))} />
          <Stat label="Reste à payer (factures)" value={fcfa(unpaid.reduce((s, i) => s + i.patient_amount - i.paid, 0))} hint={`${unpaid.length} facture(s)`} />
          <Stat label="Avoirs accordés" value={fcfa((notes ?? []).reduce((s, n) => s + n.amount, 0))} />
        </div>
      </div>

      {printed && (
        <div className="print-area mb-6 rounded-lg border border-line p-4" data-recu-avance>
          <p className="text-lg font-bold">{staff.clinic.name}</p>
          <p className="font-semibold">Reçu de {DEPOSIT_KIND[printed.kind].toLowerCase()} n° {printed.number}</p>
          <p>Reçu de {fullName(p)} ({p.file_number}) la somme de <b>{fcfa(printed.amount)}</b>{printed.method ? ` (${PAY_METHOD[printed.method]})` : ""}, le {dateTimeFr(printed.received_at)}.</p>
          <p className="text-sm">Cette somme sera imputée sur les factures du patient ; le reliquat lui sera remboursé sur présentation de ce reçu.</p>
          <p className="mt-4 text-sm">Le caissier : {printed.receiver?.full_name}</p>
          <div className="no-print mt-3"><PrintButton label="Imprimer le reçu" /></div>
        </div>
      )}

      <div className="no-print">
        {write && (
          <Card title="Encaisser une caution ou une provision" className="mb-6">
            <form action={receiveDeposit.bind(null, id)} className="grid gap-3 sm:grid-cols-4">
              <Field label="Type"><Select name="kind" defaultValue={adm ? "caution" : "provision"}><option value="caution">Caution (hospitalisation)</option><option value="provision">Provision (acte programmé)</option></Select></Field>
              <Field label="Montant (FCFA)"><Input name="amount" type="number" min={1} required /></Field>
              <Field label="Mode"><Select name="method">{CASH.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
              <Field label="Référence"><Input name="reference" placeholder="n° de transaction" /></Field>
              {adm && <label className="flex items-center gap-2 text-sm sm:col-span-4"><input type="checkbox" name="admission_id" value={adm.id} defaultChecked /> Rattacher au séjour en cours n° {adm.number}</label>}
              <Field label="Remarque" className="sm:col-span-3"><Input name="notes" /></Field>
              <div className="flex items-end"><Submit>Encaisser</Submit></div>
            </form>
          </Card>
        )}

        <Table head={["N°", "Type", "Reçue le", "Montant", "Imputé", "Remboursé", "Disponible", ""]} empty="Aucune avance.">
          {list.map((d) => (
            <tr key={d.id} data-avance={d.number} className="align-top">
              <Td>{d.number}</Td>
              <Td>{DEPOSIT_KIND[d.kind]}{d.notes ? <span className="block text-xs text-muted">{d.notes}</span> : null}</Td>
              <Td>{dateFr(d.received_at)}<span className="block text-xs text-muted">{d.method ? PAY_METHOD[d.method] : "—"} · {d.receiver?.full_name}</span></Td>
              <Td className="tabular-nums">{fcfa(d.amount)}</Td><Td className="tabular-nums">{fcfa(d.applied)}</Td><Td className="tabular-nums">{fcfa(d.refunded)}</Td>
              <Td className="tabular-nums font-semibold">{avail(d) > 0 ? fcfa(avail(d)) : <Badge>Soldée</Badge>}</Td>
              <Td>
                {d.kind !== "avoir" && <Link className="text-xs text-primary" href={`${here}?avance=${d.id}`}>Reçu</Link>}
                {write && avail(d) > 0 && (
                  <div className="mt-2 flex flex-col gap-2">
                    {unpaid.length > 0 && (
                      <form action={applyDeposit.bind(null, d.id, here)} className="flex gap-1">
                        <Select name="invoice_id" className="w-44" aria-label="Facture">{unpaid.map((i) => <option key={i.id} value={i.id}>n° {String(i.number).padStart(5, "0")} — reste {fcfa(i.patient_amount - i.paid)}</option>)}</Select>
                        <Submit className="px-2 py-1 text-xs">Imputer</Submit>
                      </form>
                    )}
                    <form action={refundDeposit.bind(null, d.id, here)} className="flex gap-1">
                      <Input name="amount" type="number" min={1} max={avail(d)} defaultValue={avail(d)} className="w-24" aria-label="Montant à rembourser" />
                      <Select name="method" className="w-28" aria-label="Mode">{CASH.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
                      <Submit variant="secondary" className="px-2 py-1 text-xs">Rembourser</Submit>
                    </form>
                  </div>
                )}
              </Td>
            </tr>
          ))}
        </Table>

        {(notes ?? []).length > 0 && (
          <Card title="Avoirs" className="mt-6">
            <Table head={["N°", "Date", "Facture", "Montant", "Motif", "Imputation"]}>
              {(notes ?? []).map((n) => {
                const inv = n.invoice as unknown as { id: string; number: number };
                return <tr key={n.id}><Td>{n.number}</Td><Td>{dateFr(n.created_at)}</Td><Td><Link className="text-primary" href={`/factures/${inv.id}`}>n° {String(inv.number).padStart(5, "0")}</Link></Td><Td className="tabular-nums">{fcfa(n.amount)}</Td><Td>{n.reason}</Td><Td className="text-xs text-muted">{fcfa(n.settled)} sur la facture{n.credited ? ` · ${fcfa(n.credited)} en crédit` : ""}</Td></tr>;
              })}
            </Table>
          </Card>
        )}
      </div>
    </>
  );
}
