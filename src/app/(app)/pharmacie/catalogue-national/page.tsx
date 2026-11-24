import Link from "next/link";
import { Badge, Card, Field, Input, Notice, PageHeader, Select, Stat, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fcfa } from "@/lib/format";
import { addNational, alignPrices, autoLink, createPnaOrder, importCatalog, linkDrug } from "./actions";

export const metadata = { title: "Catalogue national des médicaments" };
type Sum = { version: { label: string; official: boolean; items: number; imported_at: string } | null; national: number; etablissement: number; relies: number; hors_liste: number; ecarts: number; au_dessus: number };
type N = { code: string; dci: string; strength: string | null; form: string; unit: string; atc: string | null; category: string; levels: string[]; pna_price: number; public_price: number };
const VUES = [["synthese", "Synthèse"], ["national", "Catalogue national"], ["correspondances", "Correspondances"], ["prix", "Écarts de prix"], ["commande", "Commander à la PNA"], ["import", "Mise à jour"]] as const;
const LEVEL: Record<string, string> = { poste: "Poste", cs: "Centre de santé", hopital: "Hôpital" };
const OK: Record<string, string> = { ajoute: "Médicament ajouté à votre catalogue au prix public.", relie: "Correspondance enregistrée.", auto: "Correspondances automatiques établies", aligne: "Prix alignés", importe: "Catalogue national mis à jour" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "pharmacie", "direction"]);
  const sp = await searchParams;
  const vue = VUES.some(([k]) => k === sp.vue) ? sp.vue : "synthese";
  const write = can(staff, ["admin", "pharmacie"]);
  const supabase = await createClient();
  const [{ data: sum }, { data: op }] = await Promise.all([supabase.rpc("national_catalog_summary"), supabase.rpc("is_platform_operator")]);
  const s = sum as Sum;

  return (
    <>
      <PageHeader title="Catalogue national des médicaments" subtitle={s?.version ? `${s.version.label} · ${s.version.items} références · ${dateFr(s.version.imported_at)}` : ""}
        actions={<Link className="rounded-lg border border-line bg-white px-3 py-2 text-sm font-semibold" href="/pharmacie">Pharmacie</Link>} />
      {s?.version && !s.version.official && <Notice tone="warn">Prix indicatifs : cette version de démonstration doit être remplacée par le fichier officiel de la PNA (onglet « Mise à jour »).</Notice>}
      {sp.ok && <Notice tone="ok">{OK[sp.ok]}{sp.n ? ` : ${sp.n}.` : ""}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <nav className="mb-4 flex flex-wrap gap-1 border-b border-line">
        {VUES.map(([k, l]) => <Link key={k} href={`?vue=${k}`} className={`border-b-2 px-3 py-2 text-sm font-semibold ${vue === k ? "border-primary text-primary" : "border-transparent text-muted"}`}>{l}</Link>)}
      </nav>
      {vue === "synthese" && s && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4" data-synthese>
          <Stat label="Références nationales" value={s.national} />
          <Stat label="Votre catalogue" value={<span data-relies={s.relies}>{s.relies} / {s.etablissement}</span>} hint="médicaments reliés au référentiel" />
          <Stat label="Hors liste nationale" value={<span data-hors-liste={s.hors_liste}>{s.hors_liste}</span>} hint="à relier ou à justifier" />
          <Stat label="Prix différents du prix public" value={<span data-ecarts={s.ecarts}>{s.ecarts}</span>} hint={`dont ${s.au_dessus} au-dessus`} />
        </div>
      )}
      {vue === "national" && <National q={sp.q ?? ""} cat={sp.cat ?? ""} niv={sp.niv ?? ""} write={write} />}
      {vue === "correspondances" && <Correspondances write={write} />}
      {vue === "prix" && <Prix write={write} />}
      {vue === "commande" && <PnaOrder write={can(staff, ["admin", "pharmacie", "achats"])} />}
      {vue === "import" && (
        <Card title="Mettre à jour le catalogue national">
          <p className="mb-3 text-sm">Fichier CSV (séparateur « ; ») avec les colonnes <code>code;dci;dosage;forme;unite;atc;categorie;niveaux;prix_cession;prix_public</code>. Les références absentes du nouveau fichier sont retirées du référentiel ; les établissements conservent leurs médicaments.</p>
          <p className="mb-3 text-sm"><a className="text-primary underline" href="/catalogue-national-modele.csv" download>Télécharger la version actuelle comme modèle</a></p>
          {op ? (
            <form action={importCatalog} className="flex flex-wrap items-end gap-3" data-import>
              <Field label="Version"><Input name="label" required placeholder="LNME 2027 · prix PNA janvier" /></Field>
              <Field label="Fichier"><Input type="file" name="file" accept=".csv,text/csv" required /></Field>
              <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" name="official" value="1" /> Version officielle</label>
              <Submit>Importer</Submit>
            </form>
          ) : <p className="text-sm text-muted">L&apos;import est réservé aux opérateurs de la plateforme : le référentiel est commun à tous les établissements.</p>}
        </Card>
      )}
    </>
  );
}

async function National({ q, cat, niv, write }: { q: string; cat: string; niv: string; write: boolean }) {
  const supabase = await createClient();
  let req = supabase.from("national_drugs").select("code, dci, strength, form, unit, atc, category, levels, pna_price, public_price").eq("active", true).order("category").order("dci").limit(200);
  if (q) req = req.ilike("dci", `%${q.replace(/[%,()]/g, " ")}%`);
  if (cat) req = req.eq("category", cat);
  if (niv) req = req.contains("levels", [niv]);
  const [{ data }, { data: mine }, { data: cats }] = await Promise.all([req, supabase.from("drugs").select("national_code").not("national_code", "is", null),
    supabase.from("national_drugs").select("category").eq("active", true)]);
  const have = new Set((mine ?? []).map((d) => d.national_code));
  const categories = [...new Set((cats ?? []).map((c) => c.category))].sort();
  return (
    <Card>
      <form className="mb-4 flex flex-wrap items-end gap-2">
        <input type="hidden" name="vue" value="national" />
        <Field label="DCI"><Input name="q" defaultValue={q} placeholder="amoxicilline" /></Field>
        <Field label="Classe"><Select name="cat" defaultValue={cat}><option value="">Toutes</option>{categories.map((c) => <option key={c}>{c}</option>)}</Select></Field>
        <Field label="Niveau"><Select name="niv" defaultValue={niv}><option value="">Tous</option>{Object.entries(LEVEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
        <Submit variant="secondary">Filtrer</Submit>
      </form>
      <Table head={["Code", "Médicament", "Classe", "Niveaux", "Prix de cession", "Prix public", ""]} empty="Aucune référence.">
        {((data ?? []) as N[]).map((n) => (
          <tr key={n.code} data-national={n.code}>
            <Td className="font-mono text-xs">{n.code}</Td>
            <Td><b>{n.dci}</b> {n.strength} <span className="text-muted">({n.form}, par {n.unit})</span>{n.atc && <div className="text-xs text-muted">ATC {n.atc}</div>}</Td>
            <Td className="text-sm">{n.category}</Td>
            <Td className="text-xs">{n.levels.map((l) => LEVEL[l] ?? l).join(", ")}</Td>
            <Td className="tabular-nums">{n.pna_price ? fcfa(n.pna_price) : <Badge tone="info">Gratuit (programme)</Badge>}</Td>
            <Td className="tabular-nums">{n.public_price ? fcfa(n.public_price) : "—"}</Td>
            <Td className="text-right">{have.has(n.code) ? <Badge tone="ok">Dans votre catalogue</Badge> : write && (
              <form action={addNational.bind(null, n.code)}><input type="hidden" name="vue" value="national" /><input type="hidden" name="q" value={q} /><Submit variant="secondary" className="px-2 py-1 text-xs">Ajouter</Submit></form>
            )}</Td>
          </tr>
        ))}
      </Table>
    </Card>
  );
}

async function Correspondances({ write }: { write: boolean }) {
  const supabase = await createClient();
  const { data: drugs } = await supabase.from("drugs").select("id, dci, form, strength, price").eq("active", true).is("national_code", null).order("dci");
  const rows = await Promise.all((drugs ?? []).map(async (d) => {
    const { data: m } = await supabase.rpc("national_match", { p_dci: d.dci, p_form: d.form, p_strength: d.strength });
    const { data: opts } = await supabase.from("national_drugs").select("code, dci, strength, form").eq("active", true).ilike("dci", `${d.dci.split(" ")[0]}%`).limit(10);
    return { d, match: m as string | null, opts: opts ?? [] };
  }));
  return (
    <Card title="Médicaments de votre catalogue non reliés au référentiel">
      {write && <form action={autoLink} className="mb-3"><Submit variant="secondary">Relier automatiquement les correspondances exactes</Submit></form>}
      <Table head={["Votre médicament", "Correspondance proposée", ""]} empty="Tous vos médicaments sont reliés au catalogue national.">
        {rows.map(({ d, match, opts }) => (
          <tr key={d.id} data-non-relie={d.dci}>
            <Td><b>{d.dci}</b> {d.strength} <span className="text-muted">({d.form})</span></Td>
            <Td>{write ? (
              <form action={linkDrug.bind(null, d.id)} className="flex flex-wrap gap-2">
                <Select name="code" defaultValue={match ?? ""} className="py-1 text-sm">
                  <option value="">— Hors liste nationale —</option>
                  {opts.map((o) => <option key={o.code} value={o.code}>{o.code} · {o.dci} {o.strength ?? ""} ({o.form})</option>)}
                </Select>
                <Submit variant="secondary" className="px-2 py-1 text-xs">Relier</Submit>
              </form>
            ) : match ?? "—"}</Td>
            <Td>{match ? <Badge tone="info">Proposition</Badge> : <Badge>Aucune</Badge>}</Td>
          </tr>
        ))}
      </Table>
    </Card>
  );
}

async function Prix({ write }: { write: boolean }) {
  const supabase = await createClient();
  const { data } = await supabase.from("drugs").select("id, dci, form, strength, unit, price, national:national_drugs(code, pna_price, public_price)").eq("active", true).not("national_code", "is", null).order("dci");
  type R = { id: string; dci: string; form: string; strength: string | null; unit: string; price: number; national: { code: string; pna_price: number; public_price: number } };
  const rows = ((data ?? []) as unknown as R[]).filter((r) => r.national.public_price > 0 && r.price !== r.national.public_price);
  return (
    <Card title="Prix de vente différents du prix public national">
      <form action={alignPrices}>
        <Table head={["", "Médicament", "Votre prix", "Prix public", "Écart", "Prix de cession"]} empty="Tous vos prix sont alignés sur le prix public.">
          {rows.map((r) => {
            const gap = Math.round(((r.price - r.national.public_price) / r.national.public_price) * 100);
            return (
              <tr key={r.id} data-ecart={r.dci}>
                <Td>{write && <input type="checkbox" name="ids" value={r.id} defaultChecked={gap > 0} />}</Td>
                <Td><b>{r.dci}</b> {r.strength} <span className="text-muted">({r.form}, par {r.unit})</span></Td>
                <Td className="tabular-nums">{fcfa(r.price)}</Td><Td className="tabular-nums">{fcfa(r.national.public_price)}</Td>
                <Td className={`tabular-nums font-semibold ${gap > 0 ? "text-danger" : "text-info"}`}>{gap > 0 ? "+" : ""}{gap} %</Td>
                <Td className="tabular-nums text-muted">{fcfa(r.national.pna_price)}</Td>
              </tr>
            );
          })}
        </Table>
        {write && rows.length > 0 && <div className="mt-3"><Submit>Aligner les prix cochés sur le prix public</Submit></div>}
      </form>
    </Card>
  );
}

/** Proposition de commande à la PNA : médicaments reliés au catalogue national, stock actuel et seuil de réapprovisionnement. */
async function PnaOrder({ write }: { write: boolean }) {
  const supabase = await createClient();
  const [{ data: drugs }, { data: nat }, { data: lots }] = await Promise.all([
    supabase.from("drugs").select("id, dci, strength, form, reorder_level, national_code").eq("active", true).not("national_code", "is", null).order("dci"),
    supabase.from("national_drugs").select("code, pna_price, unit").eq("active", true),
    supabase.from("stock_lots").select("drug_id, quantity, expiry").gt("quantity", 0),
  ]);
  const today = new Date().toISOString().slice(0, 10);
  const stock = new Map<string, number>();
  for (const l of lots ?? []) if (!l.expiry || l.expiry > today) stock.set(l.drug_id, (stock.get(l.drug_id) ?? 0) + Number(l.quantity));
  const price = new Map((nat ?? []).map((n) => [n.code, n]));
  const rows = (drugs ?? []).filter((d) => price.has(d.national_code!)).map((d) => {
    const st = stock.get(d.id) ?? 0, seuil = Number(d.reorder_level ?? 0);
    return { ...d, st, seuil, proposed: seuil > 0 && st <= seuil ? Math.max(seuil * 2 - st, 0) : 0, pna: price.get(d.national_code!)! };
  }).sort((a, b) => b.proposed - a.proposed || a.dci.localeCompare(b.dci, "fr"));
  return (
    <Card title="Bon de commande à la Pharmacie nationale d'approvisionnement">
      <p className="mb-3 text-sm text-muted">Quantités proposées : de quoi revenir au double du seuil de réapprovisionnement pour les médicaments sous le seuil. Seuls les médicaments reliés au catalogue national figurent ici. La commande créée suit le circuit des achats (approbation, envoi, réception).</p>
      {rows.length === 0 ? <p className="text-sm">Aucun médicament relié au catalogue national (onglet « Correspondances »).</p> : (
        <form action={createPnaOrder} data-pna-form>
          <Table head={["Code PNA", "Médicament", "Stock", "Seuil", "Prix de cession", "Quantité"]}>
            {rows.map((r) => (
              <tr key={r.id} data-pna-row={r.national_code}>
                <Td className="font-mono text-xs">{r.national_code}</Td>
                <Td className="text-sm">{r.dci} {r.strength ?? ""} <span className="text-muted">{r.form}</span></Td>
                <Td className={`tabular-nums ${r.st <= r.seuil && r.seuil > 0 ? "font-semibold text-danger" : ""}`}>{r.st}</Td>
                <Td className="tabular-nums">{r.seuil || "—"}</Td>
                <Td className="tabular-nums">{fcfa(r.pna.pna_price)}</Td>
                <Td><Input name={`q_${r.national_code}`} type="number" min={0} defaultValue={r.proposed || ""} className="w-24" disabled={!write} /></Td>
              </tr>))}
          </Table>
          {write && <div className="mt-3 flex flex-wrap items-end gap-3"><Field label="Note"><Input name="notes" placeholder="Commande mensuelle" /></Field><Submit>Créer le bon de commande PNA</Submit></div>}
        </form>)}
    </Card>
  );
}
