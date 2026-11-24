import Link from "next/link";
import { Badge, Card, Field, Input, Select } from "@/components/ui";
import { Submit } from "@/components/submit";
import { createClient } from "@/lib/supabase/server";
import { age } from "@/lib/format";
import { addGuardian, removeGuardian } from "./family-actions";

export const RELATION: Record<string, string> = { mere: "Mère", pere: "Père", tuteur: "Tuteur", grand_parent: "Grand-parent", autre: "Autre" };

/** Responsables légaux (mineur) et enfants rattachés (adulte). */
export async function FamilyCard({ patientId, birthDate, phone, edit }: { patientId: string; birthDate: string | null; phone: string | null; edit: boolean }) {
  const supabase = await createClient();
  const minor = birthDate ? (age(birthDate) ?? 99) < 18 : false;
  const [{ data: gs }, { data: kids }] = await Promise.all([
    supabase.from("patient_guardians").select("id, guardian_patient_id, full_name, relation, phone, legal, priority, notes, gp:patients!patient_guardians_guardian_patient_id_fkey(file_number, phone)").eq("child_id", patientId).order("priority"),
    supabase.from("patient_guardians").select("id, relation, child:patients!patient_guardians_child_id_fkey(id, first_name, last_name, file_number, birth_date)").eq("guardian_patient_id", patientId),
  ]);
  type G = { id: string; guardian_patient_id: string | null; full_name: string; relation: string; phone: string | null; legal: boolean; priority: number; notes: string | null; gp: { file_number: string; phone: string | null } | null };
  type K = { id: string; relation: string; child: { id: string; first_name: string; last_name: string; file_number: string; birth_date: string | null } | null };
  const guardians = (gs ?? []) as unknown as G[];
  const children = ((kids ?? []) as unknown as K[]).filter((k) => k.child);
  if (!minor && guardians.length === 0 && children.length === 0 && !edit) return null;
  const firstLegal = guardians.find((g) => g.legal && (g.phone || g.gp?.phone));
  return (
    <Card title={minor ? "Responsables légaux" : "Famille"} className="h-fit">
      <div id="famille" className="flex flex-col gap-3 text-sm" data-famille>
        {minor && guardians.length === 0 && <p className="text-danger" data-sans-responsable>Patient mineur sans responsable légal enregistré.</p>}
        {minor && !phone && firstLegal && <p className="text-xs text-muted" data-contact>Rappels envoyés à {firstLegal.full_name} ({firstLegal.phone || firstLegal.gp?.phone}).</p>}
        {guardians.map((g) => (
          <div key={g.id} className="flex items-start justify-between gap-2 border-b border-line pb-2 last:border-0" data-responsable={g.relation}>
            <div>
              <b>{g.full_name}</b> <span className="text-muted">· {RELATION[g.relation]}</span>{g.legal && <> <Badge tone="info">légal</Badge></>}
              <div className="text-xs text-muted">{g.phone || g.gp?.phone || "sans téléphone"}{g.guardian_patient_id && <> · <Link className="text-primary" href={`/patients/${g.guardian_patient_id}`}>dossier {g.gp?.file_number}</Link></>}{g.notes ? ` · ${g.notes}` : ""}</div>
            </div>
            {edit && <form action={removeGuardian.bind(null, patientId, g.id)}><button className="text-xs text-muted hover:text-danger">Retirer</button></form>}
          </div>
        ))}
        {children.length > 0 && (
          <div data-enfants>
            <div className="mb-1 text-xs font-semibold text-muted">Enfants</div>
            <ul className="flex flex-col gap-1">{children.map((k) => <li key={k.id}><Link className="text-primary" href={`/patients/${k.child!.id}`}>{k.child!.first_name} {k.child!.last_name}</Link> <span className="text-xs text-muted">· {k.child!.file_number}{k.child!.birth_date ? ` · ${age(k.child!.birth_date)} an(s)` : ""}</span></li>)}</ul>
          </div>
        )}
        {edit && (minor || guardians.length > 0) && (
          <details>
            <summary className="cursor-pointer text-primary">Ajouter un responsable</summary>
            <form action={addGuardian.bind(null, patientId)} className="mt-2 flex flex-col gap-2" data-ajout-responsable>
              <Field label="Lien"><Select name="relation" defaultValue="pere">{Object.entries(RELATION).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
              <Field label="N° de dossier (s'il est patient ici)"><Input name="file" placeholder="P26-00012" /></Field>
              <Field label="Ou nom complet"><Input name="name" /></Field>
              <Field label="Téléphone"><Input name="phone" inputMode="tel" /></Field>
              <Field label="NIN"><Input name="nin" inputMode="numeric" /></Field>
              <Field label="Ordre de contact"><Input name="priority" type="number" min={1} max={9} defaultValue={guardians.length + 1} /></Field>
              <label className="flex items-center gap-2"><input type="checkbox" name="legal" value="1" defaultChecked /> Responsable légal (consentement, accès au dossier)</label>
              <Field label="Remarque"><Input name="notes" placeholder="Ex. : garde alternée, jugement de tutelle du…" /></Field>
              <Submit variant="secondary">Ajouter</Submit>
            </form>
          </details>
        )}
      </div>
    </Card>
  );
}
