import Link from "next/link";
import { Card, Input, Notice, PageHeader, Stat } from "@/components/ui";
import { Submit } from "@/components/submit";
import { PrintButton } from "@/components/print-button";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, todayISO } from "@/lib/format";
import { GROUPS, PRODUCT } from "@/lib/blood";
import { expireAll, saveThresholds } from "./actions";

export const dynamic = "force-dynamic";
const OK: Record<string, string> = { seuils: "Seuils enregistrés.", perimees: "Poches périmées retirées du stock." };

/**
 * Pilotage du stock de produits sanguins : stock disponible face au seuil fixé par l'établissement, consommation des 30 derniers jours
 * et couverture en jours, poches à commander (bon imprimable), péremptions à venir et retrait groupé des poches périmées.
 */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "labo", "medecin", "direction"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const today = todayISO(), since = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const [{ data: units }, { data: used }, { data: thr }] = await Promise.all([
    supabase.from("blood_units").select("id, unit_number, product, abo, rh, expiry, status").in("status", ["disponible", "reserve"]).order("expiry"),
    supabase.from("blood_units").select("product, abo, rh").in("status", ["delivre", "transfuse"]).gte("status_at", since),
    supabase.from("blood_stock_thresholds").select("product, blood_group, min_units"),
  ]);
  const U = units ?? [];
  const avail = U.filter((u) => u.status === "disponible" && u.expiry >= today);
  const expired = U.filter((u) => u.status === "disponible" && u.expiry < today);
  const n = (p: string, g: string) => avail.filter((u) => u.product === p && `${u.abo}${u.rh}` === g).length;
  const use = (p: string, g: string) => (used ?? []).filter((u) => u.product === p && `${u.abo}${u.rh}` === g).length;
  const T = new Map((thr ?? []).map((t) => [`${t.product}${t.blood_group}`, t.min_units as number]));
  const order = Object.keys(PRODUCT).flatMap((p) => GROUPS.map((g) => ({ p, g, need: Math.max(0, (T.get(p + g) ?? 0) - n(p, g)) }))).filter((x) => x.need > 0);
  const soon = avail.filter((u) => (+new Date(u.expiry) - +new Date(today)) / 86_400_000 <= 7);
  const lab = can(staff, ["admin", "labo"]);
  const th = "px-2 py-1.5 text-xs font-semibold text-muted";
  return (
    <>
      <PageHeader title="Stock des produits sanguins" subtitle="Seuils, couverture, commandes et péremptions" actions={<Link className="text-sm text-primary" href="/banque-de-sang">Banque de sang</Link>} />
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <div className="mb-4 grid gap-3 sm:grid-cols-4" data-kpi>
        <Stat label="Poches disponibles" value={avail.length} />
        <Stat label="Sous le seuil" value={Object.keys(PRODUCT).flatMap((p) => GROUPS.filter((g) => T.has(p + g) && n(p, g) < T.get(p + g)!)).length} />
        <Stat label="Périment sous 7 jours" value={soon.length} />
        <Stat label="Périmées à retirer" value={expired.length} />
      </div>
      {!T.size && <Notice tone="info">Aucun seuil d&apos;alerte n&apos;est fixé : indiquez ci-dessous le stock minimal voulu pour chaque produit et groupe (case vide = pas d&apos;alerte).</Notice>}
      {expired.length > 0 && lab && (
        <Notice tone="warn"><span data-perimees>{expired.length} poche(s) périmée(s) encore « disponibles » : {expired.map((u) => u.unit_number).join(", ")}.</span>
          <form action={expireAll} className="mt-2"><Submit variant="secondary" className="px-2 py-1">Les retirer du stock</Submit></form></Notice>)}
      <Card title="Stock, seuil et couverture" className="mt-4">
        <form action={saveThresholds}>
          <div className="overflow-x-auto">
            <table className="w-full text-center text-sm" data-no-stack data-stock-seuils>
              <thead><tr><th className={`${th} text-left`}>Produit</th>{GROUPS.map((g) => <th key={g} className={th}>{g}</th>)}</tr></thead>
              <tbody>{Object.entries(PRODUCT).map(([p, l]) => (
                <tr key={p} className="border-t border-line align-top"><td className="py-2 text-left font-medium">{l}</td>
                  {GROUPS.map((g) => {
                    const s = n(p, g), min = T.get(p + g), u = use(p, g), cov = u ? Math.floor((s * 30) / u) : null;
                    return (
                      <td key={g} className={`py-2 ${min !== undefined && s < min ? "bg-danger/10" : ""}`} data-case={`${p}${g}`}>
                        <span className={`block text-base font-semibold ${min !== undefined && s < min ? "text-danger" : ""}`}>{s}</span>
                        <span className="block text-xs text-muted">{u} utilisée(s) / 30 j{cov !== null ? ` · ${cov} j` : ""}</span>
                        {lab ? <Input name={`s_${p}_${g}`} defaultValue={min ?? ""} inputMode="numeric" aria-label={`Seuil ${l} ${g}`} className="mx-auto mt-1 w-14 px-1 py-0.5 text-center text-xs" placeholder="seuil" />
                          : min !== undefined && <span className="text-xs">seuil {min}</span>}
                      </td>);
                  })}
                </tr>))}</tbody>
            </table>
          </div>
          {lab && <div className="mt-3"><Submit variant="secondary">Enregistrer les seuils</Submit></div>}
        </form>
      </Card>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card title="À commander pour revenir au seuil" actions={order.length ? <PrintButton label="Imprimer le bon" /> : undefined}>
          {!order.length ? <p className="text-sm text-muted">Aucun produit sous son seuil.</p> : (
            <ul className="text-sm" data-commande>{order.map((o) => <li key={o.p + o.g}>{PRODUCT[o.p]} {o.g} : {o.need} poche(s)</li>)}</ul>)}
        </Card>
        <Card title="Péremptions des 7 prochains jours (à utiliser en premier)">
          {!soon.length ? <p className="text-sm text-muted">Aucune.</p> : (
            <ul className="text-sm" data-peremptions>{soon.map((u) => <li key={u.id}>{u.unit_number} · {PRODUCT[u.product]} {u.abo}{u.rh} · périme le {dateFr(u.expiry)}</li>)}</ul>)}
        </Card>
      </div>
    </>
  );
}
