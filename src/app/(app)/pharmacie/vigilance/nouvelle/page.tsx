import { notFound } from "next/navigation";
import { Card, Field, Input, Notice, PageHeader, Select } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { todayISO } from "@/lib/format";
import { ACTION, OUTCOME, RECHALLENGE, SERIOUSNESS } from "@/lib/vigilance";
import { reportAdr } from "../../externe-actions";

export const metadata = { title: "Déclarer un effet indésirable" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "pharmacie", "medecin", "infirmier"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: p } = await supabase.from("patients").select("id, first_name, last_name, file_number").eq("id", sp.patient ?? "").maybeSingle();
  if (!p) notFound();
  const since = new Date(Date.now() - 90 * 86400000).toISOString();
  const { data: recent } = await supabase.from("prescription_items").select("drug:drugs(id, dci, strength, form), prescription:prescriptions!inner(patient_id, created_at)").eq("prescription.patient_id", p.id).gte("prescription.created_at", since);
  const drugs = new Map<string, string>();
  for (const r of (recent ?? []) as unknown as { drug: { id: string; dci: string; strength: string | null; form: string } }[]) drugs.set(r.drug.id, `${r.drug.dci} ${r.drug.strength ?? ""} ${r.drug.form}`);
  const today = todayISO();
  return (
    <>
      <PageHeader title="Déclarer un effet indésirable" subtitle={`${p.first_name} ${p.last_name} — ${p.file_number}`} />
      {sp.erreur && <div className="mb-4"><Notice tone="danger">{sp.erreur}</Notice></div>}
      <Card>
        <form action={reportAdr} className="grid gap-3 sm:grid-cols-2">
          <input type="hidden" name="patient_id" value={p.id} />
          <Field label="Médicament suspecté (prescrit ces 3 derniers mois)"><Select name="drug_id" defaultValue=""><option value="">— autre (saisir ci-contre)</option>{[...drugs].map(([id, l]) => <option key={id} value={id}>{l}</option>)}</Select></Field>
          <Field label="… ou nom du médicament"><Input name="drug_name" placeholder="si non listé (automédication, autre prescripteur)" /></Field>
          <Field label="N° de lot (si connu)"><Input name="lot" /></Field>
          <Field label="Indication"><Input name="indication" /></Field>
          <Field label="Début du traitement"><Input name="started_on" type="date" max={today} /></Field>
          <Field label="Apparition de l'effet"><Input name="onset_date" type="date" max={today} required defaultValue={today} /></Field>
          <Field label="Description de l'effet" className="sm:col-span-2"><textarea name="reaction" required minLength={5} rows={4} className="rounded-lg border border-line px-3 py-2 text-sm" placeholder="Signes, délai, examens, traitement correcteur…" /></Field>
          <Field label="Gravité"><Select name="seriousness" defaultValue="non_grave">{Object.entries(SERIOUSNESS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
          <Field label="Évolution"><Select name="outcome" defaultValue="en_cours">{Object.entries(OUTCOME).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
          <Field label="Mesure prise"><Select name="action_taken" defaultValue="arret">{Object.entries(ACTION).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
          <Field label="Réintroduction"><Select name="rechallenge" defaultValue="non_fait">{Object.entries(RECHALLENGE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
          <Field label="Autres médicaments pris" className="sm:col-span-2"><Input name="other_drugs" /></Field>
          <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" name="allergy" className="h-4 w-4" /> Ajouter ce médicament aux allergies du patient (alerte à chaque prescription)</label>
          <div className="sm:col-span-2"><Submit>Déclarer</Submit></div>
        </form>
      </Card>
    </>
  );
}
