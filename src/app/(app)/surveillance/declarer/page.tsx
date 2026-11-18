import { Card, Field, Input, Notice, PageHeader, Select, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { todayISO } from "@/lib/format";
import { IDSR_EDIT, VACCINATION } from "@/lib/idsr";
import { SurveillanceNav } from "../nav";
import { declareCase } from "../actions";

export const metadata = { title: "Déclarer un cas" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(IDSR_EDIT);
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: diseases }, { data: pat }] = await Promise.all([
    supabase.from("idsr_diseases").select("code, name, immediate").order("sort"),
    sp.patient ? supabase.from("patients").select("file_number").eq("id", sp.patient).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  return (
    <>
      <PageHeader title="Déclarer un cas" subtitle="Un diagnostic CIM-10 de maladie à déclaration obligatoire ouvre la fiche automatiquement ; ce formulaire sert aux cas suspects sans diagnostic codé." />
      <SurveillanceNav current="/surveillance/declarer" edit />
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <Card className="max-w-3xl">
        <form action={declareCase} className="grid gap-4 sm:grid-cols-2">
          <Field label="N° de dossier du patient"><Input name="file_number" required defaultValue={pat?.file_number ?? ""} placeholder="P-000123" /></Field>
          <Field label="Maladie"><Select name="disease_code" required defaultValue="">
            <option value="" disabled>Choisir…</option>
            <optgroup label="Notification immédiate">{(diseases ?? []).filter((d) => d.immediate).map((d) => <option key={d.code} value={d.code}>{d.name}</option>)}</optgroup>
            <optgroup label="Notification hebdomadaire">{(diseases ?? []).filter((d) => !d.immediate).map((d) => <option key={d.code} value={d.code}>{d.name}</option>)}</optgroup>
          </Select></Field>
          <Field label="Début des signes"><Input type="date" name="onset_date" required max={todayISO()} defaultValue={todayISO()} /></Field>
          <Field label="Classification"><Select name="classification" defaultValue="suspect"><option value="suspect">Suspect</option><option value="probable">Probable</option></Select></Field>
          <Field label="Prélèvement réalisé"><Select name="sample_taken" defaultValue="0"><option value="0">Non</option><option value="1">Oui</option></Select></Field>
          <Field label="Date du prélèvement"><Input type="date" name="sample_date" max={todayISO()} /></Field>
          <Field label="Vaccination"><Select name="vaccination" defaultValue="inconnu">{Object.entries(VACCINATION).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
          <Field label="Exposition, voyage, contacts" className="sm:col-span-2"><Textarea name="exposure" rows={2} placeholder="Retour de Touba il y a 5 jours ; frère malade" /></Field>
          <div className="sm:col-span-2"><Submit>Déclarer le cas</Submit></div>
        </form>
      </Card>
    </>
  );
}
