import Link from "next/link";
import { Badge, Card, Table, Td } from "@/components/ui";
import { createClient } from "@/lib/supabase/server";
import { dateFr } from "@/lib/format";
import { LEVEL, formByKey } from "@/lib/specialty-forms";

type Due = { form: string; due_on: string; days_late: number; note: string | null };

/** Volet du dossier patient : derniers examens spécialisés et suivis à prévoir. */
export async function SpecialtyPanel({ patientId, canWrite }: { patientId: string; canWrite: boolean }) {
  const supabase = await createClient();
  const [{ data: exams }, { data: due }] = await Promise.all([
    supabase.from("specialty_exams").select("id, specialty, form, level, target_met, alerts, created_at").eq("patient_id", patientId).order("created_at", { ascending: false }).limit(8),
    supabase.rpc("specialty_due", { p_horizon: 30, p_patient: patientId }),
  ]);
  const list = exams ?? [];
  const dues = (due ?? []) as Due[];
  return (
    <Card title="Examens spécialisés" actions={
      <span className="flex gap-3 text-sm font-semibold">
        {list.length > 0 && <Link className="text-primary" href={`/patients/${patientId}/specialites`}>Évolution</Link>}
        {canWrite && <Link className="text-primary" href={`/specialites?patient=${patientId}`}>+ Examen</Link>}
      </span>}>
      {dues.length > 0 && (
        <ul className="mb-4 flex flex-col gap-1 text-sm" data-suivis-patient>
          {dues.map((d) => {
            const f = formByKey(d.form);
            return (
              <li key={d.form} className="flex flex-wrap items-center gap-2">
                <Badge tone={d.days_late > 0 ? "danger" : "warn"}>{d.days_late > 0 ? `Suivi en retard de ${d.days_late} j` : `Suivi le ${dateFr(d.due_on)}`}</Badge>
                {f && canWrite ? <Link className="text-primary" href={`/specialites/${f.code}?form=${d.form}&patient=${patientId}`}>{f.def.label}</Link> : <span>{f?.def.label ?? d.form}</span>}
                {d.note && <span className="text-xs text-muted">{d.note}</span>}
              </li>
            );
          })}
        </ul>
      )}
      <Table head={["Date", "Examen", "Résultat"]} empty="Aucun examen spécialisé.">
        {list.map((e) => {
          const f = formByKey(e.form);
          return (
            <tr key={e.id} data-exam-row={e.form}>
              <Td><Link className="text-primary" href={`/specialites/${e.specialty}/${e.id}`}>{dateFr(e.created_at)}</Link></Td>
              <Td>{f?.def.label ?? e.form}<div className="text-xs text-muted">{f?.specialty.label}</div></Td>
              <Td><Badge tone={LEVEL[e.level]?.tone}>{LEVEL[e.level]?.label ?? e.level}</Badge>{(e.alerts as string[] | null)?.[0] && <div className="mt-1 max-w-xs truncate text-xs text-muted">{(e.alerts as string[])[0]}</div>}</Td>
            </tr>
          );
        })}
      </Table>
    </Card>
  );
}
