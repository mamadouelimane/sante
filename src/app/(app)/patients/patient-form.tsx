import { Field, Input, Select } from "@/components/ui";

type P = { first_name?: string; last_name?: string; sex?: string | null; birth_date?: string | null; phone?: string | null; address?: string | null; emergency_contact?: string | null; insurance?: string | null };

export function PatientFields({ p = {} }: { p?: P }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Prénom *"><Input name="first_name" required defaultValue={p.first_name} /></Field>
      <Field label="Nom *"><Input name="last_name" required defaultValue={p.last_name} /></Field>
      <Field label="Sexe">
        <Select name="sex" defaultValue={p.sex ?? ""}>
          <option value="">—</option><option value="F">Femme</option><option value="M">Homme</option>
        </Select>
      </Field>
      <Field label="Date de naissance"><Input name="birth_date" type="date" defaultValue={p.birth_date ?? ""} /></Field>
      <Field label="Téléphone"><Input name="phone" type="tel" placeholder="77 000 00 00" defaultValue={p.phone ?? ""} /></Field>
      <Field label="Adresse / quartier"><Input name="address" placeholder="Parcelles Assainies, U15" defaultValue={p.address ?? ""} /></Field>
      <Field label="Personne à prévenir"><Input name="emergency_contact" placeholder="Nom et téléphone" defaultValue={p.emergency_contact ?? ""} /></Field>
      <Field label="Assurance / IPM"><Input name="insurance" placeholder="ex. IPM, n° de carte" defaultValue={p.insurance ?? ""} /></Field>
    </div>
  );
}
