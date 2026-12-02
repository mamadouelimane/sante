import { Card, Field, Input, Notice, PageHeader, Select, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { age, fcfa, fullName } from "@/lib/format";
import { MODALITY } from "@/lib/labels";
import { requestImaging } from "../actions";
import { RETOUR_DOSSIER } from "@/lib/retour";

export const metadata = { title: "Demande d'imagerie" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: exams }, { data: patient }, { data: found }] = await Promise.all([
    supabase.from("imaging_exams").select("id, name, modality, price, preparation").eq("active", true).order("modality").order("name"),
    sp.patient ? supabase.from("patients").select("id, first_name, last_name, file_number, sex, birth_date, allergies").eq("id", sp.patient).maybeSingle() : Promise.resolve({ data: null }),
    !sp.patient && sp.q ? supabase.from("patients").select("id, first_name, last_name, file_number").or(`last_name.ilike.%${sp.q.replace(/[%,()]/g, "")}%,first_name.ilike.%${sp.q.replace(/[%,()]/g, "")}%,file_number.ilike.%${sp.q.replace(/[%,()]/g, "")}%`).limit(10) : Promise.resolve({ data: null }),
  ]);
  const years = age(patient?.birth_date);
  const fertile = patient?.sex === "F" && years !== null && years >= 12 && years <= 50;
  const groups = Object.entries(MODALITY).map(([k, l]) => [l, (exams ?? []).filter((e) => e.modality === k)] as const).filter(([, l]) => l.length);

  return (
    <>
      <PageHeader title="Demande d'examen d'imagerie" subtitle={patient ? `${fullName(patient)} · ${patient.file_number}` : "Choisissez d'abord le patient"} />
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      {!patient ? (
        <Card>
          <form className="flex gap-2">
            <Input name="q" defaultValue={sp.q ?? ""} placeholder="Nom ou n° de dossier" />
            <button className="rounded-lg border border-line bg-white px-3 py-2 text-sm font-semibold">Chercher</button>
          </form>
          <ul className="mt-4 flex flex-col gap-1">
            {(found ?? []).map((p) => <li key={p.id}><a className="text-primary" href={`/imagerie/nouvelle?patient=${p.id}`}>{fullName(p)} · {p.file_number}</a></li>)}
          </ul>
        </Card>
      ) : (
        <Card>
          <form action={requestImaging} className="flex flex-col gap-4">
            <input type="hidden" name="patient_id" value={patient.id} />
            {sp.retour === RETOUR_DOSSIER && <input type="hidden" name="retour" value={RETOUR_DOSSIER} />}
            {sp.visit && <input type="hidden" name="visit_id" value={sp.visit} />}
            {sp.admission && <input type="hidden" name="admission_id" value={sp.admission} />}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Examen *">
                <Select name="exam_id" required defaultValue="">
                  <option value="" disabled>Choisir…</option>
                  {groups.map(([label, list]) => (
                    <optgroup key={label} label={label}>{list.map((e) => <option key={e.id} value={e.id}>{e.name} — {fcfa(e.price)}</option>)}</optgroup>
                  ))}
                </Select>
              </Field>
              <Field label="Urgence"><Select name="urgency"><option value="normale">Programmée</option><option value="urgente">Urgente</option></Select></Field>
            </div>
            <Field label="Renseignements cliniques *" hint="Obligatoires : ils justifient l'examen (principe de justification en radioprotection)."><Textarea name="clinical_info" required minLength={10} rows={3} /></Field>
            <Field label="Question posée au radiologue"><Input name="question" placeholder="Ex. : épanchement pleural ? fracture ?" /></Field>
            {fertile && (
              <Field label="Grossesse possible ? *" hint="Obligatoire pour un examen irradiant chez une femme de 12 à 50 ans.">
                <Select name="pregnancy" required defaultValue=""><option value="" disabled>Choisir…</option><option value="non">Non</option><option value="inconnue">Ne sait pas</option><option value="oui">Oui, enceinte</option></Select>
              </Field>
            )}
            {patient.allergies?.length > 0 && <Notice tone="warn">Allergies connues : {patient.allergies.join(", ")}. Signalez-les si un produit de contraste est prévu.</Notice>}
            <div><Submit>Envoyer la demande</Submit></div>
          </form>
        </Card>
      )}
    </>
  );
}
