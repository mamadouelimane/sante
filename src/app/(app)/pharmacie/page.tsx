import Link from "next/link";
import { Badge, Card, Field, Input, Notice, PageHeader, Select, Stat, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr, fcfa, fullName } from "@/lib/format";
import { MOVE_KIND, RX_STATUS } from "@/lib/labels";
import { adjustLot, receiveLot, saveDrug } from "./actions";

export const metadata = { title: "Pharmacie" };
const TABS = [["ordonnances", "Ordonnances à délivrer"], ["stock", "Stock et lots"], ["mouvements", "Mouvements"], ["catalogue", "Catalogue"]] as const;

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "pharmacie", "medecin", "infirmier", "direction"]);
  const sp = await searchParams;
  const vue = TABS.some(([k]) => k === sp.vue) ? sp.vue : "ordonnances";
  const supabase = await createClient();
  const today = new Date().toISOString().slice(0, 10);
  const soon = new Date(Date.now() + 90 * 86_400_000).toISOString().slice(0, 10);
  const write = can(staff, ["admin", "pharmacie"]);

  const [{ data: drugs }, { data: lots }, { count: toServe }] = await Promise.all([
    supabase.from("drugs").select("*").order("dci"),
    supabase.from("stock_lots").select("id, drug_id, lot_number, expiry, quantity, unit_cost, supplier").gt("quantity", 0).order("expiry"),
    supabase.from("prescriptions").select("id", { count: "exact", head: true }).in("status", ["a_dispenser", "partielle"]).gte("created_at", new Date(Date.now() - 7 * 86_400_000).toISOString()),
  ]);
  const valid = (lots ?? []).filter((l) => l.expiry > today);
  const stock = new Map<string, number>();
  for (const l of valid) stock.set(l.drug_id, (stock.get(l.drug_id) ?? 0) + l.quantity);
  const active = (drugs ?? []).filter((d) => d.active);
  const low = active.filter((d) => (stock.get(d.id) ?? 0) <= d.reorder_level);
  const expired = (lots ?? []).filter((l) => l.expiry <= today);
  const expiring = valid.filter((l) => l.expiry <= soon);
  const value = valid.reduce((s, l) => s + l.quantity * l.unit_cost, 0);
  const drugName = new Map((drugs ?? []).map((d) => [d.id, `${d.dci} ${d.form} ${d.strength ?? ""}`.trim()]));

  return (
    <>
      <PageHeader title="Pharmacie" subtitle="Délivrance, stock par lot, catalogue"
        actions={can(staff, ["admin", "direction", "medecin", "pharmacie"]) ? <>
          {can(staff, ["admin", "pharmacie"]) && <Link className="rounded-lg border border-line bg-white px-3 py-2 text-sm font-semibold" href="/pharmacie/comptoir">Vente au comptoir</Link>}
          {can(staff, ["admin", "pharmacie", "qualite"]) && <Link className="rounded-lg border border-line bg-white px-3 py-2 text-sm font-semibold" href="/pharmacie/gs1">Traçabilité GS1</Link>}
          {can(staff, ["admin", "pharmacie", "medecin"]) && <Link className="rounded-lg border border-line bg-white px-3 py-2 text-sm font-semibold" href="/pharmacie/posologies">Posologies pédiatriques</Link>}
          {can(staff, ["admin", "pharmacie", "medecin"]) && <Link className="rounded-lg border border-line bg-white px-3 py-2 text-sm font-semibold" href="/pharmacie/preparations">Préparations</Link>}
          <Link className="rounded-lg border border-line bg-white px-3 py-2 text-sm font-semibold" href="/pharmacie/vigilance">Pharmacovigilance</Link>
          {can(staff, ["admin", "pharmacie", "direction"]) && <Link className="rounded-lg border border-line bg-white px-3 py-2 text-sm font-semibold" href="/pharmacie/inventaire">Inventaire</Link>}
          {can(staff, ["admin", "pharmacie", "direction"]) && <Link className="rounded-lg border border-line bg-white px-3 py-2 text-sm font-semibold" href="/pharmacie/catalogue-national">Catalogue national</Link>}
          {can(staff, ["admin", "pharmacie"]) && <Link className="rounded-lg border border-line bg-white px-3 py-2 text-sm font-semibold" href="/pharmacie/validation">Analyse pharmaceutique</Link>}
          {can(staff, ["admin", "pharmacie"]) && <Link className="rounded-lg border border-line bg-white px-3 py-2 text-sm font-semibold" href="/pharmacie/journaliere">Dispensation journalière</Link>}
          <Link className="rounded-lg border border-line bg-white px-3 py-2 text-sm font-semibold" href="/pharmacie/antibiotiques">Antibiotiques à réévaluer</Link>
          {can(staff, ["admin", "pharmacie", "direction"]) && <Link className="rounded-lg border border-line bg-white px-3 py-2 text-sm font-semibold" href="/pharmacie/stupefiants">Stupéfiants</Link>}
          <Link className="rounded-lg border border-line bg-white px-3 py-2 text-sm font-semibold" href="/pharmacie/indicateurs">Pharmacie clinique</Link>
          <Link className="rounded-lg border border-line bg-white px-3 py-2 text-sm font-semibold" href="/prescriptions/indicateurs">Indicateurs de prescription</Link></> : undefined} />
      {sp.ok && <Notice tone="ok">Enregistré.</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="mb-6 grid gap-4 sm:grid-cols-4">
        <Stat label="Ordonnances à délivrer" value={toServe ?? 0} />
        <Stat label="Sous le seuil de commande" value={low.length} hint={`sur ${active.length} médicaments`} />
        <Stat label="Lots périmés à retirer" value={expired.length} hint={`${expiring.length} lot(s) périment sous 90 jours`} />
        <Stat label="Valeur du stock" value={fcfa(value)} hint="au coût d'achat" />
      </div>
      <nav className="mb-6 flex flex-wrap gap-1 border-b border-line">
        {TABS.map(([k, l]) => <Link key={k} href={`/pharmacie?vue=${k}`} className={`-mb-px border-b-2 px-3 py-2 text-sm ${vue === k ? "border-primary font-semibold text-primary" : "border-transparent text-muted"}`}>{l}</Link>)}
      </nav>

      {vue === "ordonnances" && <Ordonnances />}

      {vue === "stock" && (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="flex flex-col gap-6 lg:col-span-2">
            {expired.length > 0 && (
              <Card title="Lots périmés à retirer">
                <Table head={["Médicament", "Lot", "Péremption", "Quantité", ""]}>
                  {expired.map((l) => (
                    <tr key={l.id}>
                      <Td>{drugName.get(l.drug_id)}</Td><Td>{l.lot_number}</Td><Td className="text-danger">{dateFr(l.expiry)}</Td><Td className="tabular-nums">{l.quantity}</Td>
                      <Td>{write && <form action={adjustLot}><input type="hidden" name="lot_id" value={l.id} /><input type="hidden" name="kind" value="perime" /><input type="hidden" name="current" value={l.quantity} /><input type="hidden" name="reason" value="Retrait des périmés" /><Submit variant="danger" className="px-2 py-1 text-xs">Retirer</Submit></form>}</Td>
                    </tr>
                  ))}
                </Table>
              </Card>
            )}
            <Table head={["Médicament", "Stock", "Seuil", "Lots (péremption)", ""]} empty="Catalogue vide.">
              {active.map((d) => {
                const q = stock.get(d.id) ?? 0;
                const dl = valid.filter((l) => l.drug_id === d.id);
                return (
                  <tr key={d.id} data-drug={d.dci}>
                    <Td><b>{d.dci}</b> <span className="text-muted">{d.form} {d.strength}</span>{d.high_risk && <> <Badge tone="warn">haut risque</Badge></>}</Td>
                    <Td className={`tabular-nums font-semibold ${q <= d.reorder_level ? "text-danger" : ""}`}>{q} <span className="font-normal text-muted">{d.unit}</span></Td>
                    <Td className="tabular-nums text-muted">{d.reorder_level}</Td>
                    <Td className="text-xs">{dl.map((l) => <div key={l.id} className={l.expiry <= soon ? "text-warn" : ""}>{l.lot_number} · {l.quantity} · {dateFr(l.expiry)}</div>)}</Td>
                    <Td>
                      {write && dl.length > 0 && (
                        <details>
                          <summary className="cursor-pointer text-sm text-primary">Ajuster</summary>
                          <form action={adjustLot} className="mt-2 flex w-56 flex-col gap-2">
                            <Select name="lot_id">{dl.map((l) => <option key={l.id} value={l.id}>{l.lot_number} ({l.quantity})</option>)}</Select>
                            <Select name="kind" defaultValue="ajustement"><option value="ajustement">Inventaire</option><option value="retour">Retour</option></Select>
                            <Input name="delta" type="number" placeholder="+ ou − quantité" required />
                            <Input name="reason" placeholder="Motif (obligatoire)" required />
                            <Submit className="py-1">OK</Submit>
                          </form>
                        </details>
                      )}
                    </Td>
                  </tr>
                );
              })}
            </Table>
          </div>
          {write && (
            <Card title="Réception d'un lot" className="h-fit">
              <form action={receiveLot} className="flex flex-col gap-3">
                <Field label="Médicament"><Select name="drug_id" required defaultValue="">{[<option key="" value="" disabled>— Choisir —</option>, ...active.map((d) => <option key={d.id} value={d.id}>{d.dci} {d.form} {d.strength ?? ""}</option>)]}</Select></Field>
                <Field label="N° de lot"><Input name="lot_number" required /></Field>
                <Field label="Date de péremption"><Input name="expiry" type="date" required min={today} /></Field>
                <Field label="Quantité reçue"><Input name="quantity" type="number" min={1} required /></Field>
                <Field label="Coût unitaire (FCFA)"><Input name="unit_cost" type="number" min={0} defaultValue={0} /></Field>
                <Field label="Fournisseur"><Input name="supplier" placeholder="PNA, PRA de Dakar…" /></Field>
                <Submit>Enregistrer l&apos;entrée</Submit>
              </form>
            </Card>
          )}
        </div>
      )}

      {vue === "mouvements" && <Mouvements names={drugName} />}

      {vue === "catalogue" && (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <Table head={["DCI", "Forme / dosage", "ATC", "Prix", "Classes allergiques", ""]}>
              {(drugs ?? []).map((d) => (
                <tr key={d.id} className={d.active ? "" : "opacity-50"}>
                  <Td className="font-medium">{d.dci}{d.high_risk && <> <Badge tone="warn">haut risque</Badge></>}</Td>
                  <Td>{d.form} {d.strength}</Td><Td className="text-muted">{d.atc ?? "—"}</Td><Td className="tabular-nums">{fcfa(d.price)}</Td>
                  <Td className="text-xs text-muted">{(d.allergens ?? []).join(", ") || "—"}</Td>
                  <Td>{write && (
                    <details>
                      <summary className="cursor-pointer text-sm text-primary">Modifier</summary>
                      <DrugForm d={d} />
                    </details>
                  )}</Td>
                </tr>
              ))}
            </Table>
          </div>
          {write && <Card title="Nouveau médicament" className="h-fit"><DrugForm /></Card>}
        </div>
      )}
    </>
  );
}

type D = { id: string; dci: string; name: string | null; form: string; strength: string | null; unit: string; atc: string | null; price: number; reorder_level: number; high_risk: boolean; otc: boolean; allergens: string[]; active: boolean };
function DrugForm({ d }: { d?: D }) {
  return (
    <form action={saveDrug} className="mt-2 flex flex-col gap-2">
      {d && <input type="hidden" name="id" value={d.id} />}
      <Field label="DCI"><Input name="dci" defaultValue={d?.dci} required /></Field>
      <Field label="Nom commercial"><Input name="name" defaultValue={d?.name ?? ""} /></Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Forme"><Input name="form" defaultValue={d?.form ?? "comprimé"} /></Field>
        <Field label="Dosage"><Input name="strength" defaultValue={d?.strength ?? ""} /></Field>
        <Field label="Unité délivrée"><Input name="unit" defaultValue={d?.unit ?? "comprimé"} /></Field>
        <Field label="Code ATC"><Input name="atc" defaultValue={d?.atc ?? ""} /></Field>
        <Field label="Prix unitaire"><Input name="price" type="number" min={0} defaultValue={d?.price ?? 0} /></Field>
        <Field label="Seuil de commande"><Input name="reorder_level" type="number" min={0} defaultValue={d?.reorder_level ?? 0} /></Field>
      </div>
      <Field label="Classes allergiques" hint="Séparées par des virgules"><Input name="allergens" defaultValue={(d?.allergens ?? []).join(", ")} /></Field>
      <Select name="high_risk" defaultValue={d?.high_risk ? "1" : "0"}><option value="0">Risque standard</option><option value="1">Médicament à haut risque</option></Select>
      <Select name="otc" defaultValue={d?.otc ? "1" : "0"} aria-label="Délivrance"><option value="0">Sur ordonnance</option><option value="1">Vente libre</option></Select>
      {d && <Select name="active" defaultValue={d.active ? "1" : "0"}><option value="1">Actif</option><option value="0">Retiré du catalogue</option></Select>}
      <Submit className="py-1">{d ? "Enregistrer" : "Ajouter"}</Submit>
    </form>
  );
}

async function Ordonnances() {
  const supabase = await createClient();
  const { data } = await supabase.from("prescriptions")
    .select("id, number, status, created_at, alerts_overridden, patient:patients(first_name, last_name, file_number), prescriber:profiles!prescriptions_prescriber_id_fkey(full_name), items:prescription_items(id)")
    .in("status", ["a_dispenser", "partielle"]).gte("created_at", new Date(Date.now() - 7 * 86_400_000).toISOString()).order("created_at").limit(100);
  // au-delà de 7 jours, le patient s'est en général servi en officine : l'ordonnance sort de la file (elle reste consultable dans le dossier)
  const { count: stale } = await supabase.from("prescriptions").select("id", { count: "exact", head: true })
    .in("status", ["a_dispenser", "partielle"]).lt("created_at", new Date(Date.now() - 7 * 86_400_000).toISOString());
  type R = { id: string; number: number; status: string; created_at: string; alerts_overridden: string | null; patient: { first_name: string; last_name: string; file_number: string } | null; prescriber: { full_name: string } | null; items: { id: string }[] };
  return (
    <>
    {!!stale && <p className="mb-2 text-xs text-muted" data-stale={stale}>{stale} ordonnance(s) de plus de 7 jours jamais retirée(s) ne sont plus affichées : elles restent consultables dans le dossier du patient.</p>}
    <Table head={["N°", "Patient", "Prescripteur", "Reçue", "Lignes", "Statut"]} empty="Aucune ordonnance en attente.">
      {((data ?? []) as unknown as R[]).map((r) => (
        <tr key={r.id}>
          <Td><Link className="font-semibold text-primary" href={`/prescriptions/${r.id}`}>{r.number}</Link></Td>
          <Td>{fullName(r.patient)}<div className="text-xs text-muted">{r.patient?.file_number}</div></Td>
          <Td>{r.prescriber?.full_name ?? "—"}</Td>
          <Td className="tabular-nums">{dateTimeFr(r.created_at)}</Td>
          <Td className="tabular-nums">{r.items.length}</Td>
          <Td><Badge tone={RX_STATUS[r.status]?.tone}>{RX_STATUS[r.status]?.label}</Badge>{r.alerts_overridden && <> <Badge tone="warn">alerte</Badge></>}</Td>
        </tr>
      ))}
    </Table>
    </>
  );
}

async function Mouvements({ names }: { names: Map<string, string> }) {
  const supabase = await createClient();
  const { data } = await supabase.from("stock_moves").select("id, drug_id, kind, quantity, reason, at").order("at", { ascending: false }).limit(200);
  return (
    <Table head={["Date", "Médicament", "Type", "Quantité", "Motif"]} empty="Aucun mouvement.">
      {(data ?? []).map((m) => (
        <tr key={m.id}>
          <Td className="tabular-nums">{dateTimeFr(m.at)}</Td><Td>{names.get(m.drug_id)}</Td><Td>{MOVE_KIND[m.kind]}</Td>
          <Td className={`tabular-nums font-semibold ${m.quantity < 0 ? "text-danger" : "text-ok"}`}>{m.quantity > 0 ? "+" : ""}{m.quantity}</Td>
          <Td className="text-muted">{m.reason ?? "—"}</Td>
        </tr>
      ))}
    </Table>
  );
}
