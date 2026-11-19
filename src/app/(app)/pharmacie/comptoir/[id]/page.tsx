import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Notice } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr, fcfa } from "@/lib/format";
import { cancelCounter } from "../../externe-actions";

export const metadata = { title: "Reçu de vente" };
const METHOD: Record<string, string> = { especes: "Espèces", wave: "Wave", orange_money: "Orange Money", carte: "Carte", autre: "Autre" };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "pharmacie", "caisse", "comptable", "direction"]);
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: s } = await supabase.from("counter_sales").select("*, items:counter_sale_items(label, quantity, unit_price), seller:profiles!counter_sales_sold_by_fkey(full_name)").eq("id", id).maybeSingle();
  if (!s) notFound();
  return (
    <div className="mx-auto max-w-md">
      {sp.erreur && <div className="no-print mb-4"><Notice tone="danger">{sp.erreur}</Notice></div>}
      {sp.ok && <div className="no-print mb-4"><Notice tone="ok">Vente annulée : les produits sont revenus en stock.</Notice></div>}
      <div className="no-print mb-4 flex gap-3 text-sm"><Link className="text-primary underline" href="/pharmacie/comptoir">Nouvelle vente</Link></div>
      <article className="print-area rounded-xl border border-line bg-white p-6 text-sm" data-recu>
        <h1 className="text-center text-lg font-bold">{staff.clinic.name}</h1>
        <p className="text-center text-xs">Pharmacie — vente n° {s.number} — {dateTimeFr(s.sold_at)}</p>
        {s.status === "annulee" && <p className="my-2 text-center"><Badge tone="danger">ANNULÉE — {s.cancel_reason}</Badge></p>}
        {s.customer_name && <p className="mt-3">Client : {s.customer_name}</p>}
        {s.external_prescriber && <p>Ordonnance : {s.external_prescriber} du {new Date(s.external_rx_date).toLocaleDateString("fr-FR")}</p>}
        <table className="my-4 w-full"><tbody>
          {(s.items as { label: string; quantity: number; unit_price: number }[]).map((i, k) => (
            <tr key={k} className="border-b border-line/50"><td className="py-1">{i.label}</td><td className="py-1 text-right">{i.quantity} × {fcfa(i.unit_price)}</td><td className="py-1 text-right font-semibold">{fcfa(i.quantity * i.unit_price)}</td></tr>
          ))}
        </tbody></table>
        <p className="text-right text-lg font-bold" data-total>Total : {fcfa(s.total)}</p>
        <p className="text-right text-xs">Payé : {METHOD[s.method]}{s.reference ? ` (${s.reference})` : ""} · servi par {s.seller?.full_name ?? ""}</p>
      </article>
      <button className="no-print mt-4 rounded-lg border border-line px-3 py-2 text-sm" data-imprimer>Imprimer : Ctrl+P</button>
      {s.status === "payee" && ["admin", "pharmacie"].includes(staff.role) && (
        <form action={cancelCounter.bind(null, s.id)} className="no-print mt-6 flex flex-wrap gap-2 border-t border-line pt-4">
          <input name="reason" placeholder="Motif de l'annulation" className="flex-1 rounded-lg border border-line px-3 py-2 text-sm" />
          <Submit variant="secondary">Annuler la vente</Submit>
        </form>
      )}
    </div>
  );
}
