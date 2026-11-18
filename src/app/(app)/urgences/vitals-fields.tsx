import { Field, Input, Select } from "@/components/ui";
import { GCS_EYES, GCS_MOTOR, GCS_VERBAL } from "@/lib/er-scores";

/** Constantes de tri et de réévaluation : NEWS2 et Glasgow sont calculés à l'enregistrement. */
export function VitalsFields({ compact = false }: { compact?: boolean }) {
  const n = (name: string, label: string, ph?: string) => <Field label={label}><Input name={name} inputMode="decimal" placeholder={ph} /></Field>;
  return (
    <div className={compact ? "grid grid-cols-2 gap-2" : "grid grid-cols-2 gap-2 sm:grid-cols-5"}>
      {n("sys", "TA systolique", "mmHg")}{n("dia", "TA diastolique", "mmHg")}{n("hr", "Pouls", "/min")}{n("rr", "Fréq. resp.", "/min")}{n("spo2", "SpO₂ %")}
      {n("temp", "Température", "°C")}
      <Field label="Conscience (AVPU)"><Select name="avpu" defaultValue=""><option value="">Selon Glasgow</option><option value="A">A · alerte</option><option value="C">C · confusion récente</option><option value="V">V · réagit à la voix</option><option value="P">P · réagit à la douleur</option><option value="U">U · aucune réaction</option></Select></Field>
      <Field label="Glasgow · yeux"><Select name="gcs_e" defaultValue=""><option value="">—</option>{GCS_EYES.map(([v, l]) => <option key={v} value={v}>{v} · {l}</option>)}</Select></Field>
      <Field label="Glasgow · verbal"><Select name="gcs_v" defaultValue=""><option value="">—</option>{GCS_VERBAL.map(([v, l]) => <option key={v} value={v}>{v} · {l}</option>)}</Select></Field>
      <Field label="Glasgow · moteur"><Select name="gcs_m" defaultValue=""><option value="">—</option>{GCS_MOTOR.map(([v, l]) => <option key={v} value={v}>{v} · {l}</option>)}</Select></Field>
      {n("pain", "Douleur (0-10)")}
      <label className="flex items-end gap-2 pb-2 text-sm"><input type="checkbox" name="o2" value="1" /> Sous oxygène</label>
    </div>
  );
}
