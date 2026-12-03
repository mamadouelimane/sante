import Link from "next/link";
import { Badge, Card, Input, Notice, PageHeader, Select } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr } from "@/lib/format";
import { StoreNav } from "../nav";
import { count, removeItem, replenish, saveItem } from "./actions";

export const dynamic = "force-dynamic";
const OK: Record<string, string> = { dotation: "Dotation enregistrée.", retire: "Article retiré de la dotation.", inventaire: "Inventaire de l'armoire enregistré.", demande: "Demande de réapprovisionnement envoyée au magasin." };
type It = { article_id: string; par_level: number; reorder_level: number; quantity: number; counted_at: string | null; article: { code: string; name: string; unit: string } | null };

/**
 * Dotations des services : armoire de chaque service (dotation cible, seuil, quantité constatée), inventaire, demande au magasin
 * générée pour revenir à la dotation, armoire réapprovisionnée à la réception de la livraison.
 */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await getStaff();
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: depts }, { data: prof }] = await Promise.all([supabase.from("departments").select("id, name").order("name"), supabase.from("profiles").select("department_id").eq("id", staff.id).maybeSingle()]);
  const dept = sp.service || prof?.department_id || depts?.[0]?.id || "";
  const [{ data: its }, { data: arts }, { data: open }] = await Promise.all([
    dept ? supabase.from("ward_cabinet_items").select("article_id, par_level, reorder_level, quantity, counted_at, article:articles(code, name, unit)").eq("department_id", dept) : { data: [] },
    supabase.from("articles").select("id, code, name, unit").eq("active", true).order("name"),
    dept ? supabase.from("requisitions").select("id, number, status").eq("department_id", dept).in("status", ["en_validation", "validee", "livree"]).order("created_at", { ascending: false }) : { data: [] },
  ]);
  const I = ((its ?? []) as unknown as It[]).sort((a, b) => (a.article?.name ?? "").localeCompare(b.article?.name ?? ""));
  const low = I.filter((x) => Number(x.quantity) <= Number(x.reorder_level));
  const manage = can(staff, ["admin", "achats", "direction"]), nurse = can(staff, ["admin", "achats", "infirmier", "medecin", "direction"]);
  const lastCount = I.map((x) => x.counted_at).filter(Boolean).sort().at(-1);
  return (
    <>
      <PageHeader title="Dotations des services" subtitle="Armoires de service, inventaire et réapprovisionnement depuis le magasin" />
      <StoreNav current="/logistique/dotations" keeper={can(staff, ["admin", "achats"])} />
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <form className="mb-4 flex gap-2"><Select name="service" defaultValue={dept} className="w-72">{(depts ?? []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select><Submit variant="ghost">Afficher</Submit></form>
      {(open ?? []).length > 0 && <Notice tone="info">Demandes en cours pour ce service : {(open ?? []).map((r) => <Link key={r.id} className="mr-2 underline" href={`/logistique/demandes/${r.id}`}>{r.number}</Link>)}</Notice>}
      <Card title={`Armoire du service (${I.length} article(s) · ${low.length} au seuil)`} actions={nurse && low.length > 0 ? <form action={replenish.bind(null, dept)}><Submit variant="secondary" className="px-2 py-1" pendingText="…">Demander le réapprovisionnement</Submit></form> : undefined}>
        {!I.length ? <p className="text-sm text-muted">Aucune dotation définie pour ce service.</p> : (
          <form action={count.bind(null, dept)}>
            <table className="w-full text-sm" data-armoire>
              <thead><tr className="text-left text-xs text-muted"><th>Article</th><th>Dotation</th><th>Seuil</th><th>En armoire</th><th>À demander</th>{nurse && <th>Compté</th>}{manage && <th />}</tr></thead>
              <tbody>{I.map((x) => { const isLow = Number(x.quantity) <= Number(x.reorder_level);
                return (
                  <tr key={x.article_id} className="border-t border-line" data-article={x.article?.code}>
                    <td className="py-1.5">{x.article?.name}</td><td>{x.par_level} {x.article?.unit}</td><td>{x.reorder_level}</td>
                    <td className={isLow ? "font-semibold text-danger" : ""} data-quantite>{x.quantity}{isLow && <span className="ml-1"><Badge tone="danger">au seuil</Badge></span>}</td>
                    <td data-a-demander>{isLow ? Number(x.par_level) - Number(x.quantity) : ""}</td>
                    {nurse && <td><Input name={`q_${x.article_id}`} inputMode="decimal" className="w-20 py-0.5" aria-label={`Quantité comptée ${x.article?.name}`} /></td>}
                    {manage && <td><Submit variant="ghost" className="px-1 py-0 text-xs" formAction={removeItem.bind(null, dept, x.article_id)}>Retirer</Submit></td>}
                  </tr>); })}</tbody>
            </table>
            {nurse && <div className="mt-3 flex items-center gap-3"><Submit variant="secondary">Enregistrer l&apos;inventaire</Submit>{lastCount && <span className="text-xs text-muted">Dernier inventaire : {dateTimeFr(lastCount)}</span>}</div>}
          </form>)}
      </Card>
      {manage && dept && (
        <Card title="Ajouter ou modifier un article de la dotation" className="mt-4 max-w-3xl">
          <form action={saveItem.bind(null, dept)} className="flex flex-wrap items-end gap-2" data-form-dotation>
            <Select name="article_id" required defaultValue="" className="w-72">{[<option key="" value="" disabled>Article du magasin</option>, ...(arts ?? []).map((a) => <option key={a.id} value={a.id}>{a.name} ({a.code})</option>)]}</Select>
            <Input name="par_level" placeholder="Dotation" inputMode="decimal" className="w-24" /><Input name="reorder_level" placeholder="Seuil" inputMode="decimal" className="w-24" />
            <Submit variant="secondary">Enregistrer</Submit>
          </form>
        </Card>)}
    </>
  );
}
