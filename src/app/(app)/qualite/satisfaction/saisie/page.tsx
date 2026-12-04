import Link from "next/link";
import { Button, Field, Notice, PageHeader, Select, Textarea } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { DIMS, SETTING } from "@/lib/certification";
import { addFeedback } from "../actions";

export const metadata = { title: "Recueil de satisfaction" };
const FACES = ["Très mécontent", "Mécontent", "Moyen", "Satisfait", "Très satisfait"];

function Scale({ name, label, required }: { name: string; label: string; required?: boolean }) {
  return (
    <fieldset className="rounded-lg border border-line p-3" data-echelle={name}>
      <legend className="px-1 text-sm font-semibold">{label}{required ? " *" : ""}</legend>
      <div className="flex flex-wrap gap-2">{FACES.map((t, i) => (
        <label key={i} className="flex cursor-pointer items-center gap-1 rounded-lg border border-line px-3 py-2 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/10">
          <input type="radio" name={name} value={i + 1} required={required} className="sr-only" />{i + 1} · {t}</label>))}</div>
    </fieldset>
  );
}

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "qualite", "accueil", "infirmier", "secretariat"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: deps } = await supabase.from("departments").select("id, name").eq("active", true).order("sort").order("name");
  const borne = sp.borne === "1";
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={borne ? "Votre avis compte" : "Saisie d'un questionnaire de satisfaction"} subtitle={borne ? "Questionnaire anonyme, une minute" : "Questionnaire papier ou entretien, en consultation comme en hospitalisation"}
        actions={!borne ? <Link className="text-sm text-primary" href={`/qualite/satisfaction/saisie?borne=1&service=${sp.service ?? ""}&cadre=${sp.cadre ?? ""}`}>Passer en mode borne</Link> : undefined} />
      {sp.merci && <Notice tone="ok"><span data-merci>Merci, l&apos;avis est enregistré.</span></Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <form action={addFeedback} className="flex flex-col gap-3" data-form-avis>
        <input type="hidden" name="channel" value={borne ? "borne" : "papier"} />
        <div className="grid gap-2 sm:grid-cols-2">
          <Field label="Service"><Select name="department_id" defaultValue={sp.service ?? ""}><option value="">—</option>{(deps ?? []).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select></Field>
          <Field label="Parcours"><Select name="setting" defaultValue={sp.cadre || "consultation"}>{Object.entries(SETTING).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
        </div>
        <Scale name="global" label="Dans l'ensemble, êtes-vous satisfait(e) ?" required />
        {DIMS.map(([k, v]) => <Scale key={k} name={k} label={`${v} (facultatif)`} />)}
        <fieldset className="rounded-lg border border-line p-3"><legend className="px-1 text-sm font-semibold">Recommanderiez-vous l&apos;établissement à un proche ?</legend>
          <div className="flex gap-4 text-sm"><label><input type="radio" name="recommend" value="oui" /> Oui</label><label><input type="radio" name="recommend" value="non" /> Non</label></div></fieldset>
        <Field label="Un commentaire ?"><Textarea name="comment" rows={3} /></Field>
        <div><Button>Envoyer</Button></div>
      </form>
    </div>
  );
}
