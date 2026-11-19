import { notFound } from "next/navigation";
import { PrintButton } from "@/components/print-button";
import { PrintHeader } from "@/components/print-header";
import { getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fcfa, fullName } from "@/lib/format";
import { quoteTotals } from "@/lib/quotes";

export const metadata = { title: "Devis" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const staff = await getStaff();
  const { id } = await params;
  const supabase = await createClient();
  const { data: q } = await supabase.from("quotes").select("*, patient:patients(first_name, last_name, file_number), payer:payers(name), items:quote_items(id, label, quantity, unit_price)").eq("id", id).maybeSingle();
  if (!q) notFound();
  const p = q.patient as { first_name: string; last_name: string; file_number: string };
  const items = q.items as { id: string; label: string; quantity: number; unit_price: number }[];
  const t = quoteTotals(items, q.discount, q.coverage_rate);
  return (
    <div className="mx-auto max-w-3xl">
      <div className="no-print mb-4 flex justify-end"><PrintButton /></div>
      <article className="print-area rounded-xl border border-line bg-white p-10 text-sm">
        <PrintHeader clinic={staff.clinic} title="DEVIS" right={<div className="text-sm">N° {q.number}<br />{dateFr(q.created_at)}</div>} />
        <div className="mb-6 rounded-lg bg-bg p-4"><b>{fullName(p)}</b> — dossier {p.file_number}<br />Objet : {q.title}</div>
        <table className="mb-6 w-full">
          <thead className="border-b-2 border-ink text-left text-xs uppercase"><tr><th className="py-2">Désignation</th><th>Qté</th><th className="text-right">P.U.</th><th className="text-right">Montant</th></tr></thead>
          <tbody className="divide-y divide-line">{items.map((l) => <tr key={l.id}><td className="py-2">{l.label}</td><td>{l.quantity}</td><td className="text-right tabular-nums">{fcfa(l.unit_price)}</td><td className="text-right tabular-nums">{fcfa(l.quantity * l.unit_price)}</td></tr>)}</tbody>
        </table>
        <div className="ml-auto w-72 space-y-1">
          {q.discount > 0 && <div className="flex justify-between"><span>Remise</span><span>− {fcfa(q.discount)}</span></div>}
          <div className="flex justify-between border-t-2 border-ink pt-1 text-base font-bold"><span>Total estimé</span><span>{fcfa(t.total)}</span></div>
          {t.payer > 0 && <div className="flex justify-between"><span>Prise en charge {(q.payer as { name: string } | null)?.name} ({q.coverage_rate} %)</span><span>− {fcfa(t.payer)}</span></div>}
          <div className="flex justify-between font-bold"><span>Reste à charge estimé</span><span>{fcfa(t.patient)}</span></div>
        </div>
        <p className="mt-8 text-xs text-muted">Devis valable jusqu&apos;au {dateFr(q.valid_until)}. Estimation établie selon les tarifs en vigueur, hors complications et actes imprévus ; la facture définitive porte sur les soins réellement effectués.{q.notes ? ` ${q.notes}` : ""}</p>
        <div className="mt-10 flex justify-between text-sm"><div>Bon pour accord du patient<div className="mt-12 text-muted">Signature</div></div><div className="text-right">Pour l&apos;établissement<div className="mt-12 text-muted">Signature et cachet</div></div></div>
      </article>
    </div>
  );
}
