import Link from "next/link";
import { Badge, Card, Field, Input, Notice, PageHeader, Select, Stat, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fcfa } from "@/lib/format";
import { ACCOUNTING_VIEW } from "@/lib/types";
import { AccountingNav } from "../nav";
import { createAsset, importFromMaintenance, integrateAll, postDepreciation } from "../immobilisations-actions";

export const metadata = { title: "Immobilisations" };
export const dynamic = "force-dynamic";
const ASSET_ACCOUNTS: Record<string, string> = { "2411": "Matériel médical et biomédical", "2341": "Installations techniques", "2441": "Mobilier et matériel de bureau", "2442": "Matériel informatique", "245": "Matériel de transport (ambulances)", "231": "Bâtiments", "213": "Logiciels" };
type A = { id: string; number: string; label: string; account: string; cost: number; cumul: number; vnc: number; theorique: number; status: string; integrated: boolean; in_service_on: string; lifetime_months: number };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(ACCOUNTING_VIEW);
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data }, { data: deps }] = await Promise.all([
    supabase.rpc("assets_summary", { p_date: new Date().toISOString().slice(0, 10) }),
    supabase.from("departments").select("id, name").order("name"),
  ]);
  const list = (data ?? []) as A[];
  const live = list.filter((a) => a.status === "en_service");
  const sum = (k: keyof A) => live.reduce((s, a) => s + Number(a[k]), 0);
  const toIntegrate = live.filter((a) => !a.integrated).length;
  const write = ["admin", "comptable"].includes(staff.role);
  const month = new Date().toISOString().slice(0, 7);
  return (
    <>
      <PageHeader title="Immobilisations" subtitle="Registre des biens durables, amortissement linéaire au jour près, sorties d'actif"
        actions={write ? <><form action={importFromMaintenance}><Submit variant="secondary">Reprendre les équipements de la maintenance</Submit></form>{toIntegrate > 0 && <form action={integrateAll}><Submit variant="secondary">Intégrer au bilan ({toIntegrate})</Submit></form>}</> : undefined} />
      <AccountingNav current="/comptabilite/immobilisations" />
      {sp.ok && <Notice tone="ok">{sp.ok}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="mb-6 grid gap-4 sm:grid-cols-4">
        <Stat label="Valeur brute" value={fcfa(sum("cost"))} hint={`${live.length} bien(s) en service`} />
        <Stat label="Amortissements comptabilisés" value={fcfa(sum("cumul"))} />
        <Stat label="Valeur nette comptable" value={fcfa(sum("vnc"))} />
        <Stat label="Retard d'amortissement" value={fcfa(Math.max(0, sum("theorique") - sum("cumul")))} hint="à passer avec les dotations du mois" />
      </div>
      {write && (
        <form action={postDepreciation} className="mb-6 flex items-end gap-3" data-dotations>
          <label className="flex flex-col gap-1 text-sm font-medium">Mois<input type="month" name="mois" defaultValue={month} className="rounded-lg border border-line px-3 py-2" /></label>
          <Submit>Passer les dotations du mois</Submit>
        </form>
      )}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Table head={["N°", "Bien", "Compte", "Mise en service", "Valeur brute", "Amortissements", "VNC", ""]} empty="Aucune immobilisation.">
            {list.map((a) => (
              <tr key={a.id} className={a.status === "en_service" ? "" : "opacity-60"} data-immo={a.label}>
                <Td className="font-mono text-xs">{a.number}</Td>
                <Td><Link className="text-primary" href={`/comptabilite/immobilisations/${a.id}`}>{a.label}</Link><div className="text-xs text-muted">{Math.round(a.lifetime_months / 12)} ans</div></Td>
                <Td className="font-mono text-xs">{a.account}</Td>
                <Td>{dateFr(a.in_service_on)}</Td>
                <Td className="tabular-nums">{fcfa(a.cost)}</Td>
                <Td className="tabular-nums">{fcfa(a.cumul)}</Td>
                <Td className="tabular-nums font-semibold">{fcfa(a.vnc)}</Td>
                <Td>{a.status !== "en_service" ? <Badge>{a.status === "cede" ? "Cédé" : "Mis au rebut"}</Badge> : !a.integrated ? <Badge tone="warn">Hors bilan</Badge> : null}</Td>
              </tr>
            ))}
          </Table>
        </div>
        {write && (
          <Card title="Nouvelle immobilisation" className="h-fit">
            <form action={createAsset} className="flex flex-col gap-3" data-nouvelle-immo>
              <Field label="Désignation"><Input name="label" required placeholder="Échographe, groupe électrogène…" /></Field>
              <Field label="Nature"><Select name="account" defaultValue="2411">{Object.entries(ASSET_ACCOUNTS).map(([k, v]) => <option key={k} value={k}>{k} · {v}</option>)}</Select></Field>
              <Field label="Service"><Select name="department_id" defaultValue=""><option value="">—</option>{(deps ?? []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select></Field>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Acquis le"><Input name="acquired_on" type="date" required /></Field>
                <Field label="Mis en service le"><Input name="in_service_on" type="date" /></Field>
                <Field label="Coût (F CFA)"><Input name="cost" type="number" min={1} required /></Field>
                <Field label="Durée (années)"><Input name="lifetime_years" type="number" min={1} max={50} defaultValue={5} required /></Field>
                <Field label="Valeur résiduelle"><Input name="residual" type="number" min={0} defaultValue={0} /></Field>
                <Field label="Dont subvention"><Input name="subsidy" type="number" min={0} defaultValue={0} /></Field>
                <Field label="Amortissements antérieurs"><Input name="opening_depreciation" type="number" min={0} defaultValue={0} /></Field>
                <Field label="Arrêtés au"><Input name="opening_date" type="date" /></Field>
              </div>
              <Field label="Acquisition"><Select name="booking" defaultValue="integrer"><option value="integrer">Intégrer au bilan maintenant (bien antérieur, don, dotation)</option><option value="depense">Déjà comptabilisée par une facture fournisseur (compte 2…)</option><option value="plus_tard">Plus tard</option></Select></Field>
              <Submit>Enregistrer</Submit>
            </form>
          </Card>
        )}
      </div>
    </>
  );
}
