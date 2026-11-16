import { Badge, Card, Input, Select } from "@/components/ui";
import { Submit } from "@/components/submit";
import { createClient } from "@/lib/supabase/server";
import { dateFr } from "@/lib/format";
import type { Diagnosis, Icd } from "@/lib/icd";
import { addDiagnosis, setDiagnosisStatus } from "@/app/(app)/diagnostics/actions";

/** Liste de codes CIM-10 pour l'auto-complétion (un seul datalist par page). */
export async function IcdDatalist({ id = "icd-list" }: { id?: string }) {
  const supabase = await createClient();
  const { data } = await supabase.from("icd10").select("code, label").order("code");
  return (
    <datalist id={id}>
      {(data ?? []).map((c) => <option key={c.code} value={`${c.code} — ${c.label}`} />)}
    </datalist>
  );
}

/** Diagnostics codés d'une consultation ou d'une hospitalisation. */
export async function DiagnosesPanel({ patientId, visitId, admissionId, back, editable = true, title = "Diagnostics (CIM-10)" }:
  { patientId: string; visitId?: string; admissionId?: string; back: string; editable?: boolean; title?: string }) {
  const supabase = await createClient();
  let q = supabase.from("diagnoses").select("id, code, label, rank, certainty, chronic, status, onset_date, note, icd:icd10(notifiable)").neq("status", "errone").order("rank").order("created_at");
  q = visitId ? q.eq("visit_id", visitId) : q.eq("admission_id", admissionId!);
  const { data } = await q;
  const list = (data ?? []).map((d) => ({ ...d, notifiable: (d.icd as unknown as Pick<Icd, "notifiable"> | null)?.notifiable })) as Diagnosis[];
  const hasPrincipal = list.some((d) => d.rank === "principal");
  const add = addDiagnosis.bind(null, { patientId, visitId: visitId ?? null, admissionId: admissionId ?? null, back });

  return (
    <Card title={title}>
      <div className="flex flex-col gap-3 text-sm" data-diagnoses>
        {list.length === 0 && <p className="text-muted">Aucun diagnostic codé.</p>}
        {list.map((d) => (
          <div key={d.id} className="flex items-start justify-between gap-2 rounded-lg border border-line p-2">
            <div>
              <div><b className="font-mono">{d.code}</b> {d.label}</div>
              <div className="mt-1 flex flex-wrap gap-1">
                <Badge tone={d.rank === "principal" ? "primary" : "neutral"}>{d.rank === "principal" ? "Principal" : "Associé"}</Badge>
                {d.certainty === "presume" && <Badge tone="warn">Présumé</Badge>}
                {d.chronic && <Badge tone="info">Au long cours</Badge>}
                {d.notifiable && <Badge tone="danger">Déclaration obligatoire</Badge>}
                {d.status === "resolu" && <Badge tone="ok">Résolu</Badge>}
              </div>
            </div>
            {editable && <form action={setDiagnosisStatus.bind(null, d.id, "errone", back)}><Submit variant="ghost" pendingText="…" title="Saisi par erreur">Retirer</Submit></form>}
          </div>
        ))}
        {editable && (
          <form action={add} className="flex flex-col gap-2 border-t border-line pt-3">
            <Input name="icd" list="icd-list" placeholder="Tapez une maladie ou un code : paludisme, B54, HTA…" required autoComplete="off" />
            <div className="flex flex-wrap items-center gap-2">
              <Select name="rank" defaultValue={hasPrincipal ? "associe" : "principal"} className="w-auto">
                <option value="principal">Principal</option><option value="associe">Associé</option>
              </Select>
              <Select name="certainty" className="w-auto"><option value="confirme">Confirmé</option><option value="presume">Présumé</option></Select>
              <label className="flex items-center gap-1"><input type="checkbox" name="chronic" value="1" className="h-4 w-4 accent-[var(--color-primary)]" />Au long cours</label>
              <Submit variant="secondary">Ajouter</Submit>
            </div>
          </form>
        )}
      </div>
    </Card>
  );
}

/** Liste des problèmes actifs du patient (maladies au long cours non résolues) et épisodes récents. */
export async function ProblemList({ patientId, back, editable }: { patientId: string; back: string; editable: boolean }) {
  const supabase = await createClient();
  const { data } = await supabase.from("diagnoses").select("id, code, label, rank, certainty, chronic, status, onset_date, note")
    .eq("patient_id", patientId).neq("status", "errone").order("onset_date", { ascending: false }).limit(60);
  const all = (data ?? []) as Diagnosis[];
  const active = all.filter((d) => d.chronic && d.status === "actif");
  const recent = all.filter((d) => !d.chronic).slice(0, 8);
  return (
    <Card title="Problèmes actifs">
      <div className="flex flex-col gap-3 text-sm" data-problems>
        {active.length === 0 ? <p className="text-muted">Aucune maladie au long cours enregistrée.</p> : active.map((d) => (
          <div key={d.id} className="flex items-center justify-between gap-2">
            <span><b className="font-mono">{d.code}</b> {d.label} <span className="text-xs text-muted">depuis le {dateFr(d.onset_date)}</span></span>
            {editable && <form action={setDiagnosisStatus.bind(null, d.id, "resolu", back)}><Submit variant="ghost" pendingText="…">Résolu</Submit></form>}
          </div>
        ))}
        {recent.length > 0 && (
          <div className="border-t border-line pt-2">
            <div className="mb-1 text-xs font-semibold uppercase text-muted">Épisodes récents</div>
            <ul className="flex flex-col gap-1">
              {recent.map((d) => <li key={d.id}><span className="text-muted">{dateFr(d.onset_date)}</span> · <span className="font-mono">{d.code}</span> {d.label}</li>)}
            </ul>
          </div>
        )}
      </div>
    </Card>
  );
}
