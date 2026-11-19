import { Field, Input, Select } from "@/components/ui";
import { PAYER_KIND } from "@/lib/labels";
import { IdCardReader } from "@/components/id-card-reader";

type P = {
  first_name?: string; last_name?: string; sex?: string | null; birth_date?: string | null; phone?: string | null;
  address?: string | null; emergency_contact?: string | null; insurance?: string | null; nin?: string | null;
  tariff_category_id?: string | null; payer_id?: string | null; coverage_rate?: number | null; member_number?: string | null; rights_until?: string | null;
  allergies?: string[] | null; conditions?: string[] | null; blood_group?: string | null; confidential?: boolean; share_consent?: string; reminders_opt_out?: boolean;
};
export type PayerOpt = { id: string; name: string; kind: string; rate: number };

export function PatientFields({ p = {}, payers = [], categories = [] }: { p?: P; payers?: PayerOpt[]; categories?: { id: string; name: string; coefficient: number; is_default: boolean }[] }) {
  return (
    <div className="flex flex-col gap-5">
      <IdCardReader />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Prénom *"><Input name="first_name" required defaultValue={p.first_name} /></Field>
        <Field label="Nom *"><Input name="last_name" required defaultValue={p.last_name} /></Field>
        <Field label="Sexe">
          <Select name="sex" defaultValue={p.sex ?? ""}>
            <option value="">—</option><option value="F">Femme</option><option value="M">Homme</option>
          </Select>
        </Field>
        <Field label="Date de naissance"><Input name="birth_date" type="date" defaultValue={p.birth_date ?? ""} /></Field>
        <Field label="N° d'identification nationale (NIN)" hint="13 chiffres — sert à repérer les doublons">
          <Input name="nin" inputMode="numeric" pattern="[0-9 ]{13,17}" defaultValue={p.nin ?? ""} />
        </Field>
        <Field label="Téléphone"><Input name="phone" type="tel" placeholder="77 000 00 00" defaultValue={p.phone ?? ""} /></Field>
        <Field label="Adresse / quartier"><Input name="address" placeholder="Parcelles Assainies, U15" defaultValue={p.address ?? ""} /></Field>
        <Field label="Personne à prévenir"><Input name="emergency_contact" placeholder="Nom et téléphone" defaultValue={p.emergency_contact ?? ""} /></Field>
      </div>
      <fieldset className="grid gap-4 rounded-lg border border-line p-4 sm:grid-cols-2">
        <legend className="px-1 text-sm font-semibold">Prise en charge</legend>
        <Field label="Organisme payeur">
          <Select name="payer_id" defaultValue={p.payer_id ?? ""}>
            <option value="">Aucun — le patient paie tout</option>
            {payers.map((x) => <option key={x.id} value={x.id}>{x.name} ({PAYER_KIND[x.kind] ?? x.kind}, {x.rate} %)</option>)}
          </Select>
        </Field>
        <Field label="Taux de prise en charge (%)" hint="Vide = taux de l'organisme">
          <Input name="coverage_rate" type="number" min={0} max={100} defaultValue={p.payer_id ? p.coverage_rate ?? "" : ""} />
        </Field>
        <Field label="N° d'adhérent / de carte"><Input name="member_number" defaultValue={p.member_number ?? ""} /></Field>
        <Field label="Droits ouverts jusqu'au"><Input name="rights_until" type="date" defaultValue={p.rights_until ?? ""} /></Field>
        {categories.length > 1 && (
          <Field label="Catégorie tarifaire" hint="Indigent : après enquête du service social.">
            <Select name="tariff_category_id" defaultValue={p.tariff_category_id ?? ""}>
              <option value="">{categories.find((c) => c.is_default)?.name ?? "Tarif normal"} (par défaut)</option>
              {categories.filter((c) => !c.is_default).map((c) => <option key={c.id} value={c.id}>{c.name} ({c.coefficient} %)</option>)}
            </Select>
          </Field>
        )}
        <Field label="Autre assurance (texte libre)" className="sm:col-span-2"><Input name="insurance" defaultValue={p.insurance ?? ""} /></Field>
      </fieldset>
      <fieldset className="grid gap-4 rounded-lg border border-line p-4 sm:grid-cols-2">
        <legend className="px-1 text-sm font-semibold">Sécurité des soins</legend>
        <Field label="Allergies" hint="Séparées par des virgules — affichées en rouge partout">
          <Input name="allergies" placeholder="Pénicilline, arachide" defaultValue={(p.allergies ?? []).join(", ")} />
        </Field>
        <Field label="Groupe sanguin">
          <Select name="blood_group" defaultValue={p.blood_group ?? ""}>
            <option value="">—</option>
            {["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"].map((g) => <option key={g}>{g}</option>)}
          </Select>
        </Field>
        <Field label="Antécédents / maladies chroniques" className="sm:col-span-2" hint="Séparés par des virgules">
          <Input name="conditions" placeholder="HTA, diabète" defaultValue={(p.conditions ?? []).join(", ")} />
        </Field>
        <Field label="Partage du dossier avec les autres structures (dossier patient partagé)" className="sm:col-span-2" hint="À recueillir auprès du patient ; un refus bloque tout échange, y compris par l'API">
          <Select name="share_consent" defaultValue={p.share_consent ?? "non_demande"}>
            <option value="non_demande">Pas encore demandé</option><option value="accorde">Le patient accepte le partage</option><option value="refuse">Le patient refuse le partage</option>
          </Select>
        </Field>
        <label className="flex items-start gap-2 text-sm sm:col-span-2">
          <input type="checkbox" name="reminders_opt_out" value="1" defaultChecked={p.reminders_opt_out} className="mt-1 h-4 w-4" />
          <span>Le patient <b>refuse les rappels</b> de rendez-vous par SMS ou WhatsApp.</span>
        </label>
        <label className="flex items-start gap-2 text-sm sm:col-span-2">
          <input type="checkbox" name="confidential" value="1" defaultChecked={p.confidential} className="mt-1 h-4 w-4" />
          <span><b>Dossier protégé</b> (personnalité, victime, VIH, santé mentale…) : visible seulement par l&apos;administration et le créateur ; les autres doivent justifier un accès d&apos;urgence.</span>
        </label>
      </fieldset>
    </div>
  );
}
