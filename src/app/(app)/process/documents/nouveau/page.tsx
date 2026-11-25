import { Button, Card, Field, Input, Notice, PageHeader, Select, Textarea } from "@/components/ui";
import { getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { ROLE_LABEL } from "@/lib/labels";
import { ALL_ROLES } from "@/lib/types";
import { DOC_KIND } from "@/lib/process";
import { ProcessNav } from "../../nav";
import { createDoc } from "../../actions";

export const metadata = { title: "Rédiger un document" };
const TEMPLATE = "## Objet\n\n## Domaine d'application\n\n## Responsabilités\n\n## Déroulement\n1. \n2. \n\n## Documents associés\n\n## Indicateurs de suivi\n";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await getStaff();
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: procs }, { data: deps }] = await Promise.all([
    supabase.from("processes").select("id, code, name").eq("active", true).order("sort").order("code"),
    supabase.from("departments").select("id, name").eq("active", true).order("name"),
  ]);
  return (
    <>
      <PageHeader title="Rédiger un document qualité" subtitle="Le document reste un brouillon jusqu'à sa validation ; il est ensuite diffusé aux personnes concernées, qui le lisent et le signent" />
      <ProcessNav current="/process/documents" />
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <form action={createDoc} className="space-y-6" data-doc-form>
        <Card>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Titre" className="sm:col-span-2"><Input name="title" required placeholder="Ex. Prise en charge d'une hémorragie du post-partum" /></Field>
            <Field label="Type"><Select name="kind" defaultValue="procedure">{Object.entries(DOC_KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            <Field label="Processus"><Select name="process_id" defaultValue={sp.processus ?? ""}><option value="">—</option>{(procs ?? []).map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}</Select></Field>
            <Field label="Service concerné" hint="Vide : tout l'établissement"><Select name="department_id"><option value="">Tout l&apos;établissement</option>{(deps ?? []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select></Field>
            <Field label="Révision tous les (mois)"><Input name="review_months" defaultValue="24" inputMode="numeric" /></Field>
          </div>
          <fieldset className="mt-4"><legend className="mb-2 text-sm font-semibold">Diffusé à (rien de coché : tout le personnel)</legend>
            <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">{ALL_ROLES.map((r) => <label key={r} className="flex items-center gap-2"><input type="checkbox" name="audience" value={r} />{ROLE_LABEL[r]}</label>)}</div></fieldset>
        </Card>
        <Card title="Contenu">
          <Textarea name="body" defaultValue={TEMPLATE} className="min-h-[24rem] font-mono text-sm" aria-label="Contenu" />
          <p className="mt-2 text-xs text-muted">Mise en forme : « ## » pour un titre, « - » pour une liste, « 1. » pour des étapes, **gras**.</p>
        </Card>
        <Button data-create-doc>Créer le brouillon</Button>
      </form>
    </>
  );
}
