import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { qrSvg } from "@/lib/qr";
import { PrintButton } from "@/components/print-button";
import { PrintHeader } from "@/components/print-header";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr, fcfa, fullName } from "@/lib/format";
import { INVOICE_STATUS, PAY_METHOD, PAY_METHOD_ALL } from "@/lib/labels";
import { BILLING } from "@/lib/types";

export const metadata = { title: "Facture" };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(BILLING);
  const { id } = await params;
  const { format } = await searchParams;
  const supabase = await createClient();
  const { data: inv } = await supabase.from("invoices")
    .select("*, patient:patients(first_name, last_name, file_number, phone, insurance), items:invoice_items(id, label, quantity, unit_price), payments(id, amount, method, paid_at)")
    .eq("id", id).maybeSingle();
  if (!inv) notFound();
  const p = inv.patient as { first_name: string; last_name: string; file_number: string; phone: string | null; insurance: string | null };
  const items = inv.items as { id: string; label: string; quantity: number; unit_price: number }[];
  const payments = inv.payments as { id: string; amount: number; method: string; paid_at: string }[];
  const num = String(inv.number).padStart(5, "0");
  const c = staff.clinic;
  const h = await headers();
  const base = process.env.APP_URL || `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
  const qr = await qrSvg(`${base.replace(/\/$/, "")}/verifier/${inv.verification_code}`);

  if (format === "ticket") {
    return (
      <div className="mx-auto w-[80mm]">
        <div className="no-print mb-4 flex justify-end"><PrintButton /></div>
        <article className="print-area bg-white p-3 font-mono text-[11px] leading-4">
          <div className="text-center font-bold">{c.name}</div>
          <div className="text-center">{c.address}</div>
          <div className="text-center">{c.phone}</div>
          <div className="my-2 border-t border-dashed" />
          <div>Facture {num} — {dateTimeFr(inv.issued_at)}</div>
          <div>{fullName(p)} ({p.file_number})</div>
          <div className="my-2 border-t border-dashed" />
          {items.map((l) => (
            <div key={l.id}><div>{l.label}</div><div className="flex justify-between"><span>{l.quantity} x {fcfa(l.unit_price)}</span><span>{fcfa(l.quantity * l.unit_price)}</span></div></div>
          ))}
          <div className="my-2 border-t border-dashed" />
          {inv.discount > 0 && <div className="flex justify-between"><span>Remise</span><span>-{fcfa(inv.discount)}</span></div>}
          <div className="flex justify-between font-bold"><span>TOTAL</span><span>{fcfa(inv.total)}</span></div>
          {payments.map((pay) => <div key={pay.id} className="flex justify-between"><span>{PAY_METHOD_ALL[pay.method]}</span><span>{fcfa(pay.amount)}</span></div>)}
          <div className="flex justify-between font-bold"><span>RESTE</span><span>{fcfa(inv.status === "annulee" ? 0 : inv.total - inv.paid)}</span></div>
          <div className="my-2 border-t border-dashed" />
          <div className="text-center">{inv.status === "annulee" ? "*** FACTURE ANNULÉE ***" : "Merci de votre confiance"}</div>
          <div className="mx-auto mt-2 h-24 w-24" dangerouslySetInnerHTML={{ __html: qr }} />
          <div className="text-center">Vérification : {inv.verification_code}</div>
        </article>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl">
      <div className="no-print mb-4 flex justify-end"><PrintButton /></div>
      <article className="print-area relative rounded-xl border border-line bg-white p-10 text-sm">
        {inv.status === "annulee" && <div className="pointer-events-none absolute inset-0 grid place-items-center text-7xl font-black text-danger/15 -rotate-12">ANNULÉE</div>}
        <PrintHeader clinic={c} title={inv.status === "payee" ? "REÇU" : "FACTURE"} right={<div className="text-sm">N° {num}<br />{dateTimeFr(inv.issued_at)}</div>} />
        <div className="mb-6 rounded-lg bg-bg p-4">
          <b>{fullName(p)}</b> — dossier {p.file_number}{p.phone ? ` — ${p.phone}` : ""}{p.insurance ? <><br />Prise en charge : {p.insurance}</> : null}
        </div>
        <table className="mb-6 w-full">
          <thead className="border-b-2 border-ink text-left text-xs uppercase"><tr><th className="py-2">Désignation</th><th>Qté</th><th className="text-right">P.U.</th><th className="text-right">Montant</th></tr></thead>
          <tbody className="divide-y divide-line">
            {items.map((l) => <tr key={l.id}><td className="py-2">{l.label}</td><td>{l.quantity}</td><td className="text-right tabular-nums">{fcfa(l.unit_price)}</td><td className="text-right tabular-nums">{fcfa(l.quantity * l.unit_price)}</td></tr>)}
          </tbody>
        </table>
        <div className="ml-auto w-64 space-y-1">
          <div className="flex justify-between"><span>Sous-total</span><span className="tabular-nums">{fcfa(inv.subtotal)}</span></div>
          {inv.discount > 0 && <div className="flex justify-between"><span>Remise</span><span className="tabular-nums">− {fcfa(inv.discount)}</span></div>}
          <div className="flex justify-between border-t-2 border-ink pt-1 text-base font-bold"><span>Total</span><span className="tabular-nums">{fcfa(inv.total)}</span></div>
          <div className="flex justify-between"><span>Payé</span><span className="tabular-nums">{fcfa(inv.paid)}</span></div>
          <div className="flex justify-between font-bold"><span>Reste à payer</span><span className="tabular-nums">{fcfa(inv.status === "annulee" ? 0 : inv.total - inv.paid)}</span></div>
        </div>
        {payments.length > 0 && (
          <p className="mt-6 text-xs text-muted">Règlements : {payments.map((x) => `${PAY_METHOD_ALL[x.method]} ${fcfa(x.amount)} le ${dateTimeFr(x.paid_at)}`).join(" ; ")}</p>
        )}
        <div className="mt-10 flex items-end justify-between gap-4">
          <p className="text-xs text-muted">Statut : {INVOICE_STATUS[inv.status]?.label}. Arrêtée à la somme de {fcfa(inv.total)}.</p>
          <div className="flex items-center gap-2" data-qr-recu><div className="h-20 w-20" dangerouslySetInnerHTML={{ __html: qr }} /><div className="text-[10px] leading-tight text-muted">Document vérifiable<br />code <b className="font-mono text-ink">{inv.verification_code}</b></div></div>
        </div>
      </article>
    </div>
  );
}
