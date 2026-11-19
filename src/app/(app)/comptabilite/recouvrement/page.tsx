import Link from "next/link";
import { Badge, Card, Notice, PageHeader, Stat, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fcfa } from "@/lib/format";
import { AccountingNav } from "../nav";
import { remind } from "../finance-actions";

export const metadata = { title: "Recouvrement" };
const BUCKETS: [string, number, number][] = [["0–30 j", 0, 30], ["31–60 j", 31, 60], ["61–90 j", 61, 90], ["> 90 j", 91, 1e9]];
const CH: Record<string, string> = { sms: "SMS", appel: "Appel", courrier: "Courrier", visite: "Visite" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "direction", "comptable", "caisse"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: inv }, { data: rem }, { data: clinic }] = await Promise.all([
    supabase.from("invoices").select("id, number, issued_at, total, payer_amount, paid, status, patient:patients(first_name, last_name, file_number, phone)").in("status", ["impayee", "partielle"]).order("issued_at").limit(500),
    supabase.from("invoice_reminders").select("invoice_id, channel, note, promise_date, sent_at").order("sent_at", { ascending: false }),
    supabase.from("clinics").select("name, phone").eq("id", staff.clinic_id).single(),
  ]);
  type I = { id: string; number: number; issued_at: string; total: number; payer_amount: number; paid: number; patient: { first_name: string; last_name: string; file_number: string; phone: string | null } | null };
  const now = Date.now();
  const list = ((inv ?? []) as unknown as I[]).map((i) => ({ ...i, due: Math.max(0, i.total - i.payer_amount - i.paid), age: Math.floor((now - new Date(i.issued_at).getTime()) / 86400000) })).filter((i) => i.due > 0);
  const last = new Map<string, { channel: string; note: string | null; promise_date: string | null; sent_at: string; n: number }>();
  for (const r of rem ?? []) { const x = last.get(r.invoice_id); last.set(r.invoice_id, x ? { ...x, n: x.n + 1 } : { ...r, n: 1 }); }
  const total = list.reduce((t, i) => t + i.due, 0);
  const sms = (i: (typeof list)[number]) => `${clinic?.name} : bonjour ${i.patient?.first_name}, il reste ${i.due.toLocaleString("fr-FR")} FCFA à régler sur votre facture n° ${i.number}. Paiement à la caisse, par Wave ou Orange Money.${clinic?.phone ? ` Renseignements : ${clinic.phone}.` : ""}`;
  return (
    <>
      <PageHeader title="Recouvrement" subtitle="Factures patients impayées, ancienneté et relances" />
      <AccountingNav current="/comptabilite/recouvrement" />
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      {sp.ok && <Notice tone="ok">Relance enregistrée.</Notice>}
      <div className="mb-6 grid gap-3 sm:grid-cols-5">
        <Stat label="Reste à recouvrer" value={fcfa(total)} hint={`${list.length} facture(s)`} />
        {BUCKETS.map(([l, a, b]) => <Stat key={l} label={l} value={fcfa(list.filter((i) => i.age >= a && i.age <= b).reduce((t, i) => t + i.due, 0))} />)}
      </div>
      <Card title="Factures à relancer (les plus anciennes d'abord)">
        <Table head={["Facture", "Patient", "Ancienneté", "Reste dû", "Dernière relance", "Relancer"]} empty="Aucune créance patient.">
          {list.map((i) => {
            const r = last.get(i.id);
            return (
              <tr key={i.id} id={i.id} data-creance={i.number}>
                <Td><Link className="text-primary underline" href={`/factures/${i.id}`}>n° {i.number}</Link><div className="text-xs text-muted">{dateFr(i.issued_at)}</div></Td>
                <Td className="text-sm">{i.patient?.first_name} {i.patient?.last_name}<div className="text-xs text-muted">{i.patient?.phone ?? "pas de téléphone"}</div></Td>
                <Td><Badge tone={i.age > 90 ? "danger" : i.age > 30 ? "warn" : "neutral"}>{i.age} j</Badge></Td>
                <Td className="font-semibold tabular-nums">{fcfa(i.due)}</Td>
                <Td className="text-xs">{r ? <>{CH[r.channel]} le {dateFr(r.sent_at)} ({r.n}){r.promise_date ? <> · promesse au {dateFr(r.promise_date)}</> : null}{r.note ? <> · {r.note}</> : null}</> : "—"}</Td>
                <Td>
                  <form action={remind.bind(null, i.id)} className="flex flex-wrap items-center gap-1">
                    <select name="channel" defaultValue={i.patient?.phone ? "sms" : "appel"} className="rounded border border-line px-1 py-1 text-xs" aria-label="Canal">{Object.entries(CH).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                    <input type="hidden" name="sms" value={sms(i)} />
                    <input name="note" placeholder="Note" className="w-28 rounded border border-line px-2 py-1 text-xs" />
                    <input name="promise" type="date" className="rounded border border-line px-1 py-1 text-xs" aria-label="Promesse de paiement" />
                    <Submit variant="secondary" className="px-2 py-1 text-xs">Relancer</Submit>
                  </form>
                </Td>
              </tr>
            );
          })}
        </Table>
      </Card>
    </>
  );
}
