import Link from "next/link";
import { notFound } from "next/navigation";
import { PrintButton } from "@/components/print-button";
import { getStaff, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr, fcfa } from "@/lib/format";

export const metadata = { title: "Arrêté de caisse" };
const LABEL: Record<string, string> = { especes: "Espèces (factures)", wave: "Wave", orange_money: "Orange Money", carte: "Carte", assurance: "Assurance", autre: "Autre", caution: "Imputations de cautions", avoir: "Avoirs imputés",
  avances_especes: "Cautions et provisions encaissées (espèces)", remboursements_especes: "Remboursements d'avances (espèces)", ventes_comptoir_especes: "Ventes pharmacie au comptoir (espèces)" };

/** Arrêté de caisse (« Z ») : fond, encaissements par moyen, attendu, compté, écart et signatures. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  await requireRole(["admin", "caisse", "comptable", "direction", "pharmacie"]);
  const staff = await getStaff();
  const { id } = await params;
  const supabase = await createClient();
  const { data: s } = await supabase.from("cash_sessions").select("*, cashier:profiles(full_name)").eq("id", id).maybeSingle();
  if (!s) notFound();
  const { data: pays } = await supabase.from("payments").select("amount, method, paid_at, invoice:invoices(number)").eq("session_id", id).order("paid_at");
  const totals = (s.totals ?? {}) as Record<string, number>;
  return (
    <div className="mx-auto max-w-2xl">
      <div className="no-print mb-4 flex items-center justify-between"><Link className="text-sm text-primary underline" href="/caisse">Retour à la caisse</Link><PrintButton /></div>
      <article className="print-area rounded-xl border border-line bg-white p-6 text-sm" data-arrete>
        <h1 className="text-lg font-bold">Arrêté de caisse — {staff.clinic.name}</h1>
        <p className="mb-4 text-xs text-muted">Caissier(ère) : {s.cashier?.full_name} · ouverture {dateTimeFr(s.opened_at)} · {s.closed_at ? `clôture ${dateTimeFr(s.closed_at)}` : "CAISSE OUVERTE (arrêté provisoire)"}</p>
        <table className="mb-4 w-full"><tbody>
          <tr className="border-b border-line"><td className="py-1">Fond de caisse</td><td className="py-1 text-right">{fcfa(s.opening_float)}</td></tr>
          {Object.entries(totals).filter(([, v]) => Number(v) !== 0).map(([k, v]) => <tr key={k} className="border-b border-line/50"><td className="py-1">{LABEL[k] ?? k}</td><td className="py-1 text-right tabular-nums">{fcfa(v)}</td></tr>)}
          <tr className="border-b border-line font-semibold"><td className="py-1">Espèces attendues</td><td className="py-1 text-right" data-attendu>{s.expected_cash != null ? fcfa(s.expected_cash) : "—"}</td></tr>
          <tr className="border-b border-line font-semibold"><td className="py-1">Espèces comptées</td><td className="py-1 text-right">{s.counted_cash != null ? fcfa(s.counted_cash) : "—"}</td></tr>
          <tr className={`font-bold ${Number(s.difference) !== 0 ? "text-red-700" : ""}`}><td className="py-1">Écart</td><td className="py-1 text-right" data-ecart>{s.difference != null ? fcfa(s.difference) : "—"}</td></tr>
        </tbody></table>
        {s.notes && <p className="mb-4 text-xs">Explication de l&apos;écart : {s.notes}</p>}
        <h2 className="mb-1 font-semibold">Encaissements de factures ({(pays ?? []).length})</h2>
        <table className="mb-6 w-full text-xs"><tbody>
          {(pays ?? []).map((p, i) => <tr key={i} className="border-b border-line/40"><td className="py-0.5">{dateTimeFr(p.paid_at)}</td><td>Facture n° {(p.invoice as unknown as { number: number } | null)?.number}</td><td>{LABEL[p.method] ?? p.method}</td><td className="text-right">{fcfa(p.amount)}</td></tr>)}
        </tbody></table>
        <div className="grid grid-cols-2 gap-8 pt-6 text-xs"><div className="border-t border-black pt-1">Le caissier / la caissière</div><div className="border-t border-black pt-1">Le responsable financier</div></div>
      </article>
    </div>
  );
}
