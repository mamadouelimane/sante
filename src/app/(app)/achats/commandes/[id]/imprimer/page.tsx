import { notFound } from "next/navigation";
import { PrintButton } from "@/components/print-button";
import { PrintHeader } from "@/components/print-header";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fcfa } from "@/lib/format";
import { PURCHASING_VIEW } from "@/lib/types";

export const metadata = { title: "Bon de commande" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const staff = await requireRole(PURCHASING_VIEW);
  const { id } = await params;
  const supabase = await createClient();
  const { data: o } = await supabase.from("purchase_orders")
    .select("*, supplier:suppliers(name, ninea, phone, email, address), department:departments(name), approver:profiles!purchase_orders_approved_by_fkey(full_name), purchase_order_items(id, label, quantity, unit_price)")
    .eq("id", id).maybeSingle();
  if (!o) notFound();
  const s = o.supplier as { name: string; ninea: string | null; phone: string | null; email: string | null; address: string | null };
  const items = (o.purchase_order_items ?? []) as { id: string; label: string; quantity: number; unit_price: number }[];
  return (
    <div className="mx-auto max-w-3xl">
      <div className="no-print mb-4 flex justify-end"><PrintButton /></div>
      <article className="print-area rounded-xl border border-line bg-white p-10 text-sm">
        <PrintHeader clinic={staff.clinic} title="BON DE COMMANDE" right={<div className="text-right text-xs"><b>{o.number}</b><br />du {dateFr(o.order_date)}</div>} />
        <div className="mb-6 grid grid-cols-2 gap-4 rounded-lg bg-bg p-4">
          <div><b>Fournisseur</b><br />{s.name}{s.ninea ? <><br />NINEA {s.ninea}</> : null}{s.address ? <><br />{s.address}</> : null}{s.phone ? <><br />{s.phone}</> : null}</div>
          <div className="text-right">{(o.department as { name: string } | null)?.name ? <>Service : {(o.department as { name: string }).name}<br /></> : null}Livraison souhaitée : {o.expected_date ? dateFr(o.expected_date) : "dès que possible"}</div>
        </div>
        <table className="w-full">
          <thead><tr className="border-b-2 border-ink text-left text-xs uppercase text-muted"><th className="py-1">Désignation</th><th className="py-1 text-right">Quantité</th><th className="py-1 text-right">Prix unitaire</th><th className="py-1 text-right">Montant</th></tr></thead>
          <tbody>{items.map((i) => <tr key={i.id} className="border-b border-line/60"><td className="py-1.5">{i.label}</td><td className="text-right">{i.quantity}</td><td className="text-right tabular-nums">{fcfa(i.unit_price)}</td><td className="text-right tabular-nums">{fcfa(i.quantity * Number(i.unit_price))}</td></tr>)}</tbody>
          <tfoot><tr className="font-bold"><td className="py-2" colSpan={3}>TOTAL</td><td className="text-right tabular-nums">{fcfa(o.total)}</td></tr></tfoot>
        </table>
        {o.notes && <p className="mt-4"><b>Conditions :</b> {o.notes}</p>}
        <p className="mt-6 text-xs text-muted">Merci de rappeler le numéro de ce bon sur le bon de livraison et sur la facture.</p>
        <p className="mt-10 text-right">{o.approved_at ? <>Bon pour commande — {(o.approver as { full_name: string } | null)?.full_name}, le {dateFr(o.approved_at)}</> : <i>Commande non encore approuvée</i>}</p>
      </article>
    </div>
  );
}
