import { Card, Field, Input, Notice, PageHeader, Select, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { fullName } from "@/lib/format";
import { REF_RECEIVE, REF_SEND, TRANSPORT } from "@/lib/referrals";
import { createReferral } from "../actions";

export const metadata = { title: "Nouvelle référence" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const sens = sp.sens === "entrante" ? "entrante" : "sortante";
  await requireRole(sens === "entrante" ? REF_RECEIVE : REF_SEND);
  const supabase = await createClient();
  const [{ data: facilities }, { data: patient }] = await Promise.all([
    supabase.from("partner_facilities").select("id, name, linked_clinic_id").eq("active", true).order("name"),
    sp.patient ? supabase.from("patients").select("id, first_name, last_name, file_number, share_consent").eq("id", sp.patient).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const linked = (facilities ?? []).filter((f) => f.linked_clinic_id);

  return (
    <>
      <PageHeader title={sens === "sortante" ? "Référer un patient" : "Enregistrer une référence reçue"}
        subtitle={sens === "sortante" ? "La fiche de référence s'imprime pour accompagner le patient ; un établissement relié à la plateforme la reçoit directement." : "Patient arrivé avec une fiche de référence papier d'un autre établissement."} />
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <Card className="max-w-4xl">
        <form action={createReferral} className="grid gap-4 sm:grid-cols-2">
          <input type="hidden" name="direction" value={sens} />
          {patient ? (
            <><input type="hidden" name="patient_id" value={patient.id} />
              <Field label="Patient"><div className="py-2 font-semibold">{fullName(patient)} <span className="font-normal text-muted">({patient.file_number})</span></div></Field></>
          ) : <Field label="N° de dossier du patient"><Input name="file_number" required placeholder="P-000123" /></Field>}
          <Field label={sens === "sortante" ? "Établissement d'accueil" : "Établissement d'origine"} hint="Choisissez dans l'annuaire, ou saisissez le nom ci-dessous.">
            <Select name="facility_id" defaultValue="">
              <option value="">Autre (saisir le nom)</option>
              {(facilities ?? []).map((f) => <option key={f.id} value={f.id}>{f.name}{f.linked_clinic_id ? " — relié à la plateforme" : ""}</option>)}
            </Select>
          </Field>
          <Field label="Nom de l'établissement (si absent de l'annuaire)"><Input name="facility_name" /></Field>
          <Field label="Service ou spécialité demandée"><Input name="specialty" placeholder="Neurochirurgie" /></Field>
          <Field label="Urgence"><Select name="urgency" defaultValue="normale"><option value="normale">Normale</option><option value="urgente">Urgente</option></Select></Field>
          {sens === "entrante" && <Field label="Référé par"><Input name="referred_by_name" placeholder="Dr Sow, centre de santé de Pikine" /></Field>}
          <Field label="Motif de la référence" className="sm:col-span-2"><Input name="reason" required minLength={4} placeholder="Traumatisme crânien avec perte de connaissance, scanner nécessaire" /></Field>
          <Field label="Résumé clinique" className="sm:col-span-2"><Textarea name="clinical_summary" rows={3} placeholder="Histoire, examen, examens réalisés" /></Field>
          <Field label="Diagnostic CIM-10 (code)"><Input name="icd" placeholder="S06.9" /></Field>
          <Field label="Constantes au départ"><Input name="vitals" placeholder="TA 13/8, FC 92, T 37,8, SpO2 97 %" /></Field>
          <Field label="Traitements administrés" className="sm:col-span-2"><Textarea name="treatments" rows={2} /></Field>
          {sens === "sortante" && <>
            <Field label="Transport"><Select name="transport" defaultValue="personnel">{Object.entries(TRANSPORT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            <Field label="Accompagné par"><Input name="accompanied_by" placeholder="Infirmier, parent…" /></Field>
            {linked.length > 0 && (
              <label className="flex items-start gap-2 text-sm sm:col-span-2">
                <input type="checkbox" name="share_consent" value="1" defaultChecked={patient?.share_consent === "accorde"} className="mt-1" />
                <span>Le patient accepte que son identité et ce résumé soient transmis à l&apos;établissement d&apos;accueil par la plateforme (obligatoire pour un établissement relié).</span>
              </label>
            )}
          </>}
          <div className="sm:col-span-2"><Submit>{sens === "sortante" ? "Référer le patient" : "Enregistrer"}</Submit></div>
        </form>
      </Card>
    </>
  );
}
