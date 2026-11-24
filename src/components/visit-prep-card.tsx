import { createClient } from "@/lib/supabase/server";
import { dateTimeFr } from "@/lib/format";
import { PREP_FIELDS, type PrepAnswers } from "@/lib/visit-prep";
import { markPrepSeen } from "@/app/(app)/opd/prep-actions";

/** Ce que le patient a préparé avant la consultation (rendez-vous lié à la visite, ou du même jour). */
export async function VisitPrepCard({ patientId, appointmentId, day, back }: { patientId: string; appointmentId: string | null; day: string; back: string }) {
  const supabase = await createClient();
  let q = supabase.from("visit_preparations").select("id, answers, topics, topics_source, created_at, updated_at, seen_at, appointment:appointments(start_at)").eq("patient_id", patientId);
  q = appointmentId ? q.eq("appointment_id", appointmentId) : q;
  const { data } = await q.order("updated_at", { ascending: false }).limit(5);
  const prep = (data ?? []).find((x) => appointmentId || (x.appointment as unknown as { start_at: string } | null)?.start_at?.slice(0, 10) === day);
  if (!prep) return null;
  const a = prep.answers as PrepAnswers;
  return (
    <div className="rounded-xl border border-primary/40 bg-surface p-4" data-prep-card>
      <div className="mb-2 flex items-center justify-between"><h3 className="font-semibold">Préparé par le patient</h3><span className="text-xs text-muted">{dateTimeFr(prep.updated_at)}</span></div>
      <p className="mb-1 text-xs text-muted">Points à aborder {prep.topics_source === "ia" ? "(proposés par l’IA à partir des réponses du patient)" : "(repris des réponses du patient)"} :</p>
      <ul className="mb-2 list-disc pl-5 text-sm" data-topics>{((prep.topics ?? []) as string[]).map((t, i) => <li key={i} className={t.startsWith("À voir en priorité") ? "font-semibold text-danger" : ""}>{t}</li>)}</ul>
      <details className="text-sm"><summary className="cursor-pointer text-muted">Réponses du patient</summary>
        <dl className="mt-1">{PREP_FIELDS.filter(([k]) => a[k]).map(([k, l]) => <div key={k}><dt className="text-xs text-muted">{l}</dt><dd className="whitespace-pre-wrap">{a[k]}</dd></div>)}</dl></details>
      {!prep.seen_at && <form action={markPrepSeen.bind(null, prep.id, back)} className="mt-2"><button className="text-xs text-primary" data-prep-seen>Marquer comme lu</button></form>}
    </div>
  );
}
