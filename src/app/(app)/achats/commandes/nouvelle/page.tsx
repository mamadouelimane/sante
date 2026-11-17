import { Button, Card, Field, Input, Notice, PageHeader, Select } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { PURCHASING } from "@/lib/types";
import { PurchasingNav } from "../../nav";
import { LinesEditor, loadCatalog } from "../../lines";
import { createOrder } from "../../actions";

export const metadata = { title: "Nouveau bon de commande" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(PURCHASING);
  const sp = await searchParams;
  const supabase = await createClient();
  const [catalog, { data: sups }, { data: deps }] = await Promise.all([loadCatalog(supabase), supabase.from("suppliers").select("id, name").order("name"),
    supabase.from("departments").select("id, code, name").order("sort").order("name")]);
  return (
    <>
      <PageHeader title="Nouveau bon de commande" />
      <PurchasingNav current="/achats/commandes" full />
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      {(sups ?? []).length === 0 ? <Notice tone="info">Ajoutez d&apos;abord un fournisseur (onglet Fournisseurs).</Notice> : (
        <form action={createOrder} className="space-y-6">
          <Card>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Fournisseur"><Select name="supplier_id" required defaultValue="">{[<option key="" value="" disabled>Choisir…</option>, ...(sups ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)]}</Select></Field>
              <Field label="Service destinataire" hint="Pour l'imputation analytique"><Select name="department_id" defaultValue=""><option value="">Charges communes</option>{(deps ?? []).map((d) => <option key={d.id} value={d.id}>{d.code ? `${d.code} — ` : ""}{d.name}</option>)}</Select></Field>
              <Field label="Livraison souhaitée"><Input type="date" name="expected_date" /></Field>
              <Field label="Conditions, adresse de livraison" className="sm:col-span-3"><Input name="notes" /></Field>
            </div>
          </Card>
          <Card title="Lignes"><LinesEditor catalog={catalog} priceLabel="Prix unitaire (FCFA)" rows={8} /></Card>
          <Button data-create-order>Créer le bon de commande</Button>
        </form>)}
    </>
  );
}
