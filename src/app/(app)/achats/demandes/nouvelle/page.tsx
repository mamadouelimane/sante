import { Button, Card, Field, Input, Notice, PageHeader, Select, Textarea } from "@/components/ui";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { PURCHASING_VIEW } from "@/lib/types";
import { PurchasingNav } from "../../nav";
import { LinesEditor, loadCatalog } from "../../lines";
import { submitRequest } from "../../actions";

export const metadata = { title: "Nouvelle demande d'achat" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await getStaff();
  const sp = await searchParams;
  const supabase = await createClient();
  const [catalog, { data: deps }, { data: me }] = await Promise.all([loadCatalog(supabase), supabase.from("departments").select("id, code, name").order("sort").order("name"),
    supabase.from("profiles").select("department_id").eq("id", staff.id).maybeSingle()]);
  return (
    <>
      <PageHeader title="Nouvelle demande d'achat" subtitle="Exprimez le besoin de votre service ; il sera examiné puis commandé" />
      <PurchasingNav current="/achats/demandes" full={can(staff, PURCHASING_VIEW)} />
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <form action={submitRequest} className="space-y-6">
        <Card>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Service demandeur"><Select name="department_id" defaultValue={me?.department_id ?? ""}><option value="">—</option>{(deps ?? []).map((d) => <option key={d.id} value={d.id}>{d.code ? `${d.code} — ` : ""}{d.name}</option>)}</Select></Field>
            <Field label="Souhaité pour le"><Input type="date" name="needed_by" /></Field>
            <label className="mt-6 flex items-center gap-2 text-sm font-medium"><input type="checkbox" name="urgent" value="1" /> Urgent</label>
            <Field label="Justification" className="sm:col-span-3"><Textarea name="justification" rows={2} required placeholder="Ex. rupture prévue d'ici 10 jours, consommation de 30 boîtes par semaine" /></Field>
          </div>
        </Card>
        <Card title="Articles"><LinesEditor catalog={catalog} priceLabel="Prix unitaire estimé" /></Card>
        <Button data-submit-request>Envoyer la demande</Button>
      </form>
    </>
  );
}
