import { Field, Input, Select, Textarea } from "@/components/ui";
import { MEDIUM } from "@/lib/archives";

type U = { series_id?: string; title?: string; description?: string | null; department_id?: string | null; patient_id?: string | null; medium?: string; date_from?: string | null; date_to?: string | null; closed_on?: string | null; location_id?: string | null; box?: string | null };
export function UnitFields({ u = {}, series, deps, locs, archivist, patientLabel }: { u?: U; series: { id: string; code: string; title: string }[]; deps: { id: string; name: string }[]; locs: { id: string; code: string; label: string }[]; archivist: boolean; patientLabel?: string | null }) {
  return (
    <div className="grid gap-3 sm:grid-cols-4">
      <Field label="Intitulé" className="sm:col-span-3"><Input name="title" required defaultValue={u.title ?? ""} placeholder="Ex. Registre des accouchements 2019" /></Field>
      <Field label="Support"><Select name="medium" defaultValue={u.medium ?? "papier"}>{Object.entries(MEDIUM).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
      <Field label="Série (plan de classement)" className="sm:col-span-2"><Select name="series_id" required defaultValue={u.series_id ?? ""}><option value="">—</option>{series.map((s) => <option key={s.id} value={s.id}>{s.code} · {s.title}</option>)}</Select></Field>
      <Field label="Service producteur" className="sm:col-span-2"><Select name="department_id" defaultValue={u.department_id ?? ""}><option value="">—</option>{deps.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select></Field>
      <Field label="Date de début"><Input type="date" name="date_from" defaultValue={u.date_from ?? ""} /></Field>
      <Field label="Date de fin"><Input type="date" name="date_to" defaultValue={u.date_to ?? ""} /></Field>
      <Field label="Clôture du dossier" hint="Point de départ de la durée de conservation"><Input type="date" name="closed_on" defaultValue={u.closed_on ?? ""} /></Field>
      <Field label="Boîte / cote physique"><Input name="box" defaultValue={u.box ?? ""} placeholder="B-012" /></Field>
      {archivist && <Field label="Emplacement" className="sm:col-span-2"><Select name="location_id" defaultValue={u.location_id ?? ""}><option value="">— (dans le service)</option>{locs.map((l) => <option key={l.id} value={l.id}>{l.code} · {l.label}</option>)}</Select></Field>}
      <Field label="N° de dossier du patient" hint="Pour un dossier médical papier : relie l'archive au dossier du patient (accès tracés)" className="sm:col-span-2"><Input name="patient_file" defaultValue={patientLabel ?? ""} placeholder="Ex. GS-000123" /></Field>
      <Field label="Description" className="sm:col-span-4"><Textarea name="description" rows={3} defaultValue={u.description ?? ""} /></Field>
    </div>
  );
}
