import { Button, Card, Field, Input, Select } from "@/components/ui";
import { CONTRACT, MARITAL, PAY_MODE } from "@/lib/hr";

export type Emp = Record<string, string | number | boolean | null>;
type Opt = { id: string; label: string };

export function EmployeeForm({ action, e, deps, profiles, submit }: { action: (f: FormData) => Promise<void>; e?: Emp; deps: Opt[]; profiles: Opt[]; submit: string }) {
  const v = (k: string) => (e?.[k] ?? "") as string;
  return (
    <form action={action} className="space-y-6">
      <Card title="Identité">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Prénom"><Input name="first_name" defaultValue={v("first_name")} required /></Field>
          <Field label="Nom"><Input name="last_name" defaultValue={v("last_name")} required /></Field>
          <Field label="Sexe"><Select name="sex" defaultValue={v("sex")}><option value="">—</option><option value="F">Femme</option><option value="M">Homme</option></Select></Field>
          <Field label="Date de naissance"><Input type="date" name="birth_date" defaultValue={v("birth_date")} /></Field>
          <Field label="Téléphone"><Input name="phone" defaultValue={v("phone")} /></Field>
          <Field label="Courriel"><Input type="email" name="email" defaultValue={v("email")} /></Field>
          <Field label="Adresse" className="sm:col-span-2"><Input name="address" defaultValue={v("address")} /></Field>
          <Field label="Compte utilisateur" hint="Pour qu'il demande ses congés et voie ses bulletins"><Select name="profile_id" defaultValue={v("profile_id")}><option value="">Aucun</option>{profiles.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</Select></Field>
        </div>
      </Card>
      <Card title="Poste et contrat">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Fonction"><Input name="job_title" defaultValue={v("job_title")} required placeholder="Ex. Infirmier d'État" /></Field>
          <Field label="Catégorie (convention)"><Input name="category" defaultValue={v("category")} placeholder="Ex. 5e catégorie" /></Field>
          <Field label="Service"><Select name="department_id" defaultValue={v("department_id")}><option value="">—</option>{deps.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}</Select></Field>
          <Field label="Type de contrat"><Select name="contract_type" defaultValue={v("contract_type") || "cdi"}>{Object.entries(CONTRACT).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
          <Field label="Date d'embauche"><Input type="date" name="hire_date" defaultValue={v("hire_date")} required /></Field>
          <Field label="Fin de contrat" hint="Obligatoire pour un CDD"><Input type="date" name="contract_end" defaultValue={v("contract_end")} /></Field>
          <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" name="is_cadre" value="1" defaultChecked={!!e?.is_cadre} /> Cadre (régime complémentaire IPRES)</label>
        </div>
      </Card>
      <Card title="Rémunération mensuelle (FCFA)">
        <div className="grid gap-4 sm:grid-cols-4">
          <Field label="Salaire de base"><Input name="base_salary" inputMode="numeric" defaultValue={v("base_salary")} /></Field>
          <Field label="Indemnité de logement"><Input name="housing_allowance" inputMode="numeric" defaultValue={v("housing_allowance")} /></Field>
          <Field label="Indemnité de transport"><Input name="transport_allowance" inputMode="numeric" defaultValue={v("transport_allowance")} /></Field>
          <Field label="Prime de responsabilité"><Input name="responsibility_allowance" inputMode="numeric" defaultValue={v("responsibility_allowance")} /></Field>
        </div>
        <p className="mt-2 text-xs text-muted">Un fonctionnaire ou un prestataire figure dans le dossier mais n&apos;entre pas dans la paie de l&apos;établissement. La prime d&apos;ancienneté est calculée automatiquement.</p>
      </Card>
      <Card title="Situation familiale et paiement">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Situation"><Select name="marital_status" defaultValue={v("marital_status") || "celibataire"}>{Object.entries(MARITAL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
          <Field label="Enfants à charge"><Input name="children" inputMode="numeric" defaultValue={v("children") || "0"} /></Field>
          <Field label="Parts fiscales" hint="Laisser vide : calcul automatique"><Input name="tax_parts" inputMode="decimal" defaultValue={e ? v("tax_parts") : ""} /></Field>
          <Field label="Mode de paiement du salaire"><Select name="payment_method" defaultValue={v("payment_method") || "virement"}>{Object.entries(PAY_MODE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
          <Field label="N° Wave / Orange Money"><Input name="payment_phone" defaultValue={v("payment_phone")} /></Field>
          <div />
          <Field label="N° IPRES"><Input name="ipres_number" defaultValue={v("ipres_number")} /></Field>
          <Field label="N° CSS"><Input name="css_number" defaultValue={v("css_number")} /></Field>
        </div>
      </Card>
      <Button data-save-employee>{submit}</Button>
    </form>
  );
}
