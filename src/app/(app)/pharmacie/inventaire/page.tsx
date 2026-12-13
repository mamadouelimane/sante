import Link from "next/link";
import { PrintButton } from "@/components/print-button";
import { getStaff, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fcfa, todayISO } from "@/lib/format";

export const metadata = { title: "Fiche d'inventaire" };

/** Fiche d'inventaire physique : stock théorique par lot, colonnes à remplir (compté, écart), signatures. */
export default async function Page() {
  await requireRole(["admin", "pharmacie", "direction", "comptable"]);
  const staff = await getStaff();
  const supabase = await createClient();
  const [{ data: drugs }, { data: lots }] = await Promise.all([
    supabase.from("drugs").select("id, dci, form, strength").eq("active", true).order("dci"),
    supabase.from("stock_lots").select("drug_id, lot_number, expiry, quantity, unit_cost").gt("quantity", 0).order("expiry"),
  ]);
  const today = todayISO();
  const by = new Map<string, NonNullable<typeof lots>>();
  for (const l of lots ?? []) by.set(l.drug_id, [...(by.get(l.drug_id) ?? []), l]);
  const value = (lots ?? []).reduce((t, l) => t + l.quantity * l.unit_cost, 0);
  const rows = (drugs ?? []).flatMap((d) => (by.get(d.id) ?? []).map((l) => ({ d, l })));
  return (
    <div>
      <div className="no-print mb-4 flex items-center justify-between"><Link className="text-sm text-primary underline" href="/pharmacie">Retour à la pharmacie</Link><PrintButton /></div>
      <article className="print-area rounded-xl border border-line bg-white p-3 text-xs sm:p-6 print:p-6" data-inventaire>
        <h1 className="text-lg font-bold">Fiche d&apos;inventaire — {staff.clinic.name}</h1>
        <p className="mb-3">Édité le {dateFr(today)} · {rows.length} lot(s) · valeur théorique {fcfa(value)}</p>
        <div className="responsive-table overflow-x-auto print:overflow-visible" role="region" aria-label="Articles de l’inventaire" tabIndex={0}>
        <table className="w-full border-collapse" data-no-stack>
          <thead><tr className="border-b-2 border-black text-left"><th className="py-1">Médicament</th><th>Lot</th><th>Péremption</th><th className="text-right">Théorique</th><th className="w-20 text-right">Compté</th><th className="w-16 text-right">Écart</th></tr></thead>
          <tbody>{rows.map(({ d, l }, i) => (
            <tr key={i} className="border-b border-line/60" data-lot={l.lot_number}>
              <td className="py-1">{d.dci} {d.strength ?? ""} {d.form}</td><td className="font-mono">{l.lot_number}</td>
              <td className={l.expiry <= today ? "font-bold text-red-700" : ""}>{dateFr(l.expiry)}{l.expiry <= today ? " (périmé)" : ""}</td>
              <td className="text-right">{l.quantity}</td><td className="border-b border-black" /><td className="border-b border-black" />
            </tr>
          ))}</tbody>
        </table>
        </div>
        <div className="mt-10 grid grid-cols-3 gap-8"><div className="border-t border-black pt-1">Compté par</div><div className="border-t border-black pt-1">Contrôlé par</div><div className="border-t border-black pt-1">Visa de la direction</div></div>
      </article>
    </div>
  );
}
