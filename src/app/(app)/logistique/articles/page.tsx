import Link from "next/link";
import { Badge, Card, Field, Input, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { fcfa } from "@/lib/format";
import { CATEGORY, STORE_KEEPERS, qty } from "@/lib/store";
import { StoreNav } from "../nav";
import { saveArticle, saveStore } from "../actions";

export const metadata = { title: "Articles et stock" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await getStaff();
  const keeper = can(staff, STORE_KEEPERS);
  const sp = await searchParams;
  const supabase = await createClient();
  let q = supabase.from("articles").select("id, code, name, category, unit, min_qty, unit_cost, active").order("category").order("name");
  if (sp.categorie && CATEGORY[sp.categorie]) q = q.eq("category", sp.categorie);
  if (sp.q) q = q.or(`name.ilike.%${sp.q.replace(/[%,()]/g, "")}%,code.ilike.%${sp.q.replace(/[%,()]/g, "")}%`);
  const [{ data: arts }, { data: stock }, { data: stores }] = await Promise.all([q, supabase.from("store_stock").select("article_id, store_id, quantity"), supabase.from("stores").select("id, name, kind, location").eq("active", true).order("kind", { ascending: false }).order("name")]);
  const per = new Map<string, Map<string, number>>();
  for (const s of stock ?? []) { if (!per.has(s.article_id)) per.set(s.article_id, new Map()); per.get(s.article_id)!.set(s.store_id, Number(s.quantity)); }
  const st = stores ?? [];
  return (
    <>
      <PageHeader title={keeper ? "Articles et stock" : "Catalogue du magasin"} subtitle={`${st.length} magasin(s) : ${st.map((s) => s.name).join(", ")}`} />
      <StoreNav current="/logistique/articles" keeper={keeper} />
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      {sp.ok === "magasin" && <Notice tone="ok">Magasin ajouté.</Notice>}
      <form className="mb-4 flex flex-wrap gap-2">
        <Input name="q" defaultValue={sp.q ?? ""} placeholder="Rechercher un article ou un code" className="w-72" />
        <Select name="categorie" defaultValue={sp.categorie ?? ""} className="w-auto"><option value="">Toutes catégories</option>{Object.entries(CATEGORY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
        <button className="h-10 rounded-[10px] border border-line-strong bg-surface px-3 text-sm font-semibold">Filtrer</button>
      </form>
      <Card>
        <Table head={["Article", "Catégorie", ...st.map((s) => s.name), "Seuil", "Coût moyen"]} empty="Aucun article.">
          {(arts ?? []).map((a) => {
            const total = [...(per.get(a.id)?.values() ?? [])].reduce((x, y) => x + y, 0);
            return (
              <tr key={a.id} data-article={a.code}>
                <Td><Link className="font-semibold text-primary" href={`/logistique/articles/${a.id}`}>{a.name}</Link><div className="text-xs text-muted">{a.code}{!a.active ? " · inactif" : ""}</div></Td>
                <Td className="text-sm">{CATEGORY[a.category]}</Td>
                {st.map((s) => <Td key={s.id} className="tabular-nums text-sm">{qty(per.get(a.id)?.get(s.id) ?? 0)} {a.unit}</Td>)}
                <Td className="text-sm">{Number(a.min_qty) > 0 && total <= Number(a.min_qty) ? <Badge tone="warn">{qty(a.min_qty)}</Badge> : qty(a.min_qty)}</Td>
                <Td className="tabular-nums text-sm">{fcfa(a.unit_cost)}</Td>
              </tr>);
          })}
        </Table>
      </Card>
      {keeper && (
        <div className="mt-6 grid gap-6 lg:grid-cols-[2fr_1fr]">
          <Card title="Nouvel article">
            <form action={saveArticle.bind(null, null)} className="grid gap-3 sm:grid-cols-3" data-article-form>
              <Field label="Code"><Input name="code" required placeholder="CM-010" /></Field>
              <Field label="Désignation" className="sm:col-span-2"><Input name="name" required /></Field>
              <Field label="Catégorie"><Select name="category">{Object.entries(CATEGORY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
              <Field label="Unité"><Input name="unit" defaultValue="unité" /></Field>
              <Field label="Coût unitaire estimé (FCFA)"><Input name="unit_cost" inputMode="numeric" /></Field>
              <Field label="Seuil d'alerte"><Input name="min_qty" inputMode="decimal" /></Field>
              <Field label="Quantité de réapprovisionnement"><Input name="reorder_qty" inputMode="decimal" /></Field>
              <div className="flex items-end"><Submit>Ajouter l&apos;article</Submit></div>
            </form>
          </Card>
          <Card title="Nouveau magasin annexe">
            <form action={saveStore} className="flex flex-col gap-3">
              <Field label="Nom"><Input name="name" required placeholder="Magasin des urgences" /></Field>
              <Field label="Emplacement"><Input name="location" /></Field>
              <Submit variant="secondary">Ajouter</Submit>
            </form>
          </Card>
        </div>)}
    </>
  );
}
