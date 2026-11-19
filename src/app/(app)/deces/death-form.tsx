import { Field, Input, Select, Textarea } from "@/components/ui";
import { AUTOPSY, MANNER, PLACE, PREGNANCY } from "@/lib/deaths";

type D = Partial<Record<string, string | boolean | null>>;
const local = (iso: string | null | undefined) => (iso ? new Date(new Date(iso).getTime() - new Date(iso).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "");

/** Formulaire du certificat (modèle international) ; codes CIM-10 via la liste « icd-list ». */
export function DeathFields({ d = {}, labels = {}, femaleOfAge = false }: { d?: D; labels?: Record<string, string>; femaleOfAge?: boolean }) {
  const icd = (l: string) => (d[`cause_${l}_icd`] ? `${d[`cause_${l}_icd`]}${labels[String(d[`cause_${l}_icd`])] ? ` — ${labels[String(d[`cause_${l}_icd`])]}` : ""}` : "");
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Date et heure du décès *"><Input type="datetime-local" name="died_at" required defaultValue={local(d.died_at as string)} /></Field>
        <Field label="Lieu"><Select name="place" defaultValue={(d.place as string) ?? "hospitalisation"}>{Object.entries(PLACE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
        <Field label="Circonstances"><Select name="manner" defaultValue={(d.manner as string) ?? "naturelle"}>{Object.entries(MANNER).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
      </div>
      <fieldset className="rounded-lg border border-line p-4">
        <legend className="px-1 text-sm font-semibold">Partie I — enchaînement des causes (de la cause immédiate à la cause initiale)</legend>
        {[["a", "a) Cause immédiate (maladie ou état ayant directement provoqué le décès) *"], ["b", "b) due à (ou consécutive à)"], ["c", "c) due à (ou consécutive à)"], ["d", "d) due à — cause initiale"]].map(([l, label]) => (
          <div key={l} className="mb-2 grid gap-2 sm:grid-cols-6" data-cause={l}>
            <Field label={label} className="sm:col-span-3"><Input name={`cause_${l}`} defaultValue={(d[`cause_${l}`] as string) ?? ""} /></Field>
            <Field label="Code CIM-10" className="sm:col-span-2"><Input name={`icd_${l}`} list="icd-list" defaultValue={icd(l)} autoComplete="off" placeholder="Tapez une maladie ou un code" /></Field>
            <Field label="Intervalle"><Input name={`interval_${l}`} defaultValue={(d[`interval_${l}`] as string) ?? ""} placeholder="3 jours" /></Field>
          </div>
        ))}
        <p className="text-xs text-muted">La cause initiale retenue pour les statistiques est la dernière ligne renseignée (règle générale de l&apos;OMS).</p>
      </fieldset>
      <Field label="Partie II — autres états morbides ayant contribué au décès"><Textarea name="contributing" defaultValue={(d.contributing as string) ?? ""} className="min-h-16" /></Field>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Autopsie"><Select name="autopsy" defaultValue={(d.autopsy as string) ?? "non"}>{Object.entries(AUTOPSY).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
        {femaleOfAge && <Field label="Grossesse (femme de 10 à 54 ans)"><Select name="pregnancy" defaultValue={(d.pregnancy as string) ?? ""}><option value="">— Préciser —</option>{Object.entries(PREGNANCY).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>}
        <label className="flex items-end gap-2 pb-2 text-sm"><input type="checkbox" name="obstacle" value="1" defaultChecked={!!d.medicolegal_obstacle} /> Obstacle médico-légal à l&apos;inhumation</label>
      </div>
    </div>
  );
}
