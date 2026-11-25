import { notFound } from "next/navigation";
import { Card, Field, Input, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr, fcfa } from "@/lib/format";
import { CATEGORY, STORE_KEEPERS, STORE_VIEW, qty } from "@/lib/store";
import { StoreNav } from "../../nav";
import { saveArticle, storeOperation } from "../../actions";

export const metadata = { title: "Article" };
const MOVE: Record<string, string> = { entree: "Entrée", sortie: "Livraison", transfert: "Transfert", ajustement: "Inventaire", perte: "Perte", retour: "Retour" };
const OK: Record<string, string> = { cree: "Article créé.", enregistre: "Article enregistré.", mouvement: "Mouvement enregistré." };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await getStaff();
  const keeper = can(staff, STORE_KEEPERS);
  const { id } = await params; const sp = await searchParams;
  const supabase = await createClient();
  const { data: a } = await supabase.from("articles").select("*").eq("id", id).maybeSingle();
  if (!a) notFound();
  const [{ data: stock }, { data: stores }, { data: moves }] = await Promise.all([
    supabase.from("store_stock").select("store_id, quantity").eq("article_id", id),
    supabase.from("stores").select("id, name").eq("active", true).order("kind", { ascending: false }).order("name"),
    can(staff, STORE_VIEW) ? supabase.from("store_moves").select("id, at, kind, quantity, unit_cost, reason, store:stores(name), department:departments(name), user:profiles(full_name)").eq("article_id", id).order("at", { ascending: false }).limit(50) : Promise.resolve({ data: [] }),
  ]);
  const q = new Map((stock ?? []).map((s) => [s.store_id, Number(s.quantity)]));
  const storeOpts = (stores ?? []).map((s) => <option key={s.id} value={s.id}>{s.name} ({qty(q.get(s.id) ?? 0)})</option>);
  return (
    <>
      <PageHeader title={a.name} subtitle={`${a.code} · ${CATEGORY[a.category]} · coût moyen ${fcfa(a.unit_cost)} / ${a.unit}`} />
      <StoreNav current="/logistique/articles" keeper={keeper} />
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="mb-6 grid gap-3 sm:grid-cols-3" data-article-stock>
        {(stores ?? []).map((s) => <div key={s.id} className="rounded-[var(--radius-card)] border border-line bg-surface p-4"><div className="font-[family-name:var(--font-display)] text-2xl font-bold tabular-nums">{qty(q.get(s.id) ?? 0)} <span className="text-base font-normal text-muted">{a.unit}</span></div><div className="text-sm text-muted">{s.name}</div></div>)}
      </div>
      {keeper && (
        <div className="mb-6 grid gap-6 lg:grid-cols-2">
          <Card title="Mouvement de stock">
            <form action={storeOperation.bind(null, id)} className="grid gap-3 sm:grid-cols-2" data-move-form>
              <Field label="Opération"><Select name="kind"><option value="entree">Entrée (don, dotation, achat hors circuit)</option><option value="ajustement">Inventaire : quantité comptée</option><option value="perte">Perte, casse, péremption</option><option value="transfert">Transfert vers un autre magasin</option></Select></Field>
              <Field label="Magasin"><Select name="store_id">{storeOpts}</Select></Field>
              <Field label="Quantité"><Input name="quantity" inputMode="decimal" required /></Field>
              <Field label="Coût unitaire (entrée)"><Input name="unit_cost" inputMode="numeric" /></Field>
              <Field label="Vers (transfert)"><Select name="to_store"><option value="">—</option>{storeOpts}</Select></Field>
              <Field label="Motif"><Input name="reason" /></Field>
              <div><Submit>Enregistrer</Submit></div>
            </form>
          </Card>
          <Card title="Fiche article">
            <form action={saveArticle.bind(null, id)} className="grid gap-3 sm:grid-cols-2">
              <Field label="Code"><Input name="code" defaultValue={a.code} required /></Field>
              <Field label="Désignation"><Input name="name" defaultValue={a.name} required /></Field>
              <Field label="Catégorie"><Select name="category" defaultValue={a.category}>{Object.entries(CATEGORY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
              <Field label="Unité"><Input name="unit" defaultValue={a.unit} /></Field>
              <Field label="Seuil d'alerte"><Input name="min_qty" defaultValue={String(a.min_qty)} inputMode="decimal" /></Field>
              <Field label="Réapprovisionnement"><Input name="reorder_qty" defaultValue={String(a.reorder_qty)} inputMode="decimal" /></Field>
              <Field label="État"><Select name="active" defaultValue={a.active ? "1" : "0"}><option value="1">Actif</option><option value="0">Inactif</option></Select></Field>
              <div className="flex items-end"><Submit variant="secondary">Enregistrer</Submit></div>
            </form>
          </Card>
        </div>)}
      {can(staff, STORE_VIEW) && (
        <Card title="Derniers mouvements">
          <Table head={["Date", "Opération", "Magasin", "Quantité", "Service", "Motif", "Par"]} empty="Aucun mouvement.">
            {((moves ?? []) as unknown as { id: number; at: string; kind: string; quantity: number; reason: string | null; store: { name: string }; department: { name: string } | null; user: { full_name: string } | null }[]).map((m) => (
              <tr key={m.id} data-move={m.kind}>
                <Td className="text-sm">{dateTimeFr(m.at)}</Td><Td className="text-sm">{MOVE[m.kind]}</Td><Td className="text-sm">{m.store.name}</Td>
                <Td className={`tabular-nums text-sm ${Number(m.quantity) < 0 ? "text-danger" : "text-ok"}`}>{Number(m.quantity) > 0 ? "+" : ""}{qty(m.quantity)}</Td>
                <Td className="text-sm">{m.department?.name ?? "—"}</Td><Td className="text-sm text-muted">{m.reason ?? ""}</Td><Td className="text-sm">{m.user?.full_name ?? "—"}</Td>
              </tr>))}
          </Table>
        </Card>)}
    </>
  );
}
