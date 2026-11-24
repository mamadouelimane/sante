import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, Field, Notice, PageHeader, Select } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr, fullName } from "@/lib/format";
import { KIND_LABEL, dueDate, type Step } from "@/lib/pathways";
import { enrollPathway, stepDone, stopPathway } from "../../../parcours/actions";

export const metadata = { title: "Parcours de soins du patient" };
const OK: Record<string, string> = { inclus: "Patient inclus dans le parcours.", etape: "Étape enregistrée.", arrete: "Parcours arrêté." };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "medecin", "infirmier", "direction", "qualite"]);
  const { id } = await params; const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: a }, { data: pws }, { data: enr }, { data: dx }] = await Promise.all([
    supabase.from("admissions").select("id, status, patient:patients(first_name, last_name, file_number)").eq("id", id).maybeSingle(),
    supabase.from("care_pathways").select("id, name, icd_prefix, steps").eq("active", true).order("name"),
    supabase.from("pathway_enrollments").select("id, pathway_id, status, started_at, stop_reason, done:pathway_steps(step_index, outcome, note, done_at, by:profiles(full_name))").eq("admission_id", id).order("started_at"),
    supabase.from("diagnoses").select("code").eq("admission_id", id).neq("status", "errone"),
  ]);
  if (!a) notFound();
  const p = a.patient as unknown as { first_name: string; last_name: string; file_number: string };
  const today = new Date().toISOString().slice(0, 10);
  const suggested = (pws ?? []).filter((x) => x.icd_prefix && (dx ?? []).some((d) => d.code.startsWith(x.icd_prefix!.split(".")[0])) && !(enr ?? []).some((e) => e.pathway_id === x.id));
  const clin = can(staff, ["admin", "medecin", "infirmier"]), doc = can(staff, ["admin", "medecin"]);
  type D = { step_index: number; outcome: string; note: string | null; done_at: string; by: { full_name: string } | null };
  return (
    <>
      <PageHeader title={`Parcours de soins — ${fullName(p)}`} subtitle={p.file_number} actions={<Link className="text-sm text-primary" href={`/admissions/${id}`}>← Séjour</Link>} />
      {sp.ok && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      {suggested.length > 0 && <Notice tone="info">Diagnostic du séjour compatible avec : {suggested.map((s) => s.name).join(", ")}.</Notice>}
      {doc && a.status === "en_cours" && (
        <Card title="Inclure dans un parcours" className="mb-6">
          <form action={enrollPathway.bind(null, id)} className="flex items-end gap-3">
            <Field label="Parcours"><Select name="pathway_id" defaultValue={suggested[0]?.id}>{(pws ?? []).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select></Field>
            <Submit data-enroll>Inclure</Submit>
          </form>
        </Card>)}
      {(enr ?? []).map((e) => {
        const pw = (pws ?? []).find((x) => x.id === e.pathway_id); const steps = (pw?.steps ?? []) as Step[];
        const done = (e.done ?? []) as unknown as D[];
        const days = [...new Set(steps.map((s) => s.day))].sort((x, y) => x - y);
        return (
          <Card key={e.id} title={`${pw?.name} · inclus le ${dateFr(e.started_at)}`} className="mb-6">
            <p className="mb-3 text-sm" data-pw-status={e.status}>{e.status === "en_cours" ? `${done.length}/${steps.length} étapes réalisées` : e.status === "termine" ? "Parcours terminé." : `Parcours arrêté : ${e.stop_reason}`}</p>
            {days.map((d) => (
              <div key={d} className="mb-3">
                <h4 className="mb-1 text-sm font-semibold">J{d} · {dateFr(dueDate(e.started_at, d))}</h4>
                <ul className="flex flex-col gap-1.5">
                  {steps.map((s, i) => s.day !== d ? null : (() => {
                    const x = done.find((y) => y.step_index === i);
                    const late = !x && dueDate(e.started_at, s.day) < today;
                    return (
                      <li key={i} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line p-2 text-sm" data-step={i}>
                        <span><Badge tone="neutral">{KIND_LABEL[s.kind]}</Badge> {s.label}{late && <Badge tone="danger">en retard</Badge>}</span>
                        {x ? <span className="text-xs">{x.outcome === "fait" ? <Badge tone="ok">Fait</Badge> : <Badge tone="warn">Écart : {x.note}</Badge>} {x.by?.full_name} · {dateTimeFr(x.done_at)}</span>
                          : clin && e.status === "en_cours" && (
                          <span className="flex items-center gap-2">
                            <form action={stepDone.bind(null, id, e.id, i, "fait")}><button className="rounded border border-line px-2 py-0.5 text-xs font-semibold" data-done>Fait</button></form>
                            <form action={stepDone.bind(null, id, e.id, i, "ecart")} className="flex gap-1"><input name="note" placeholder="Motif de l’écart" className="w-40 rounded border border-line px-1 text-xs" /><button className="rounded border border-line px-2 py-0.5 text-xs" data-ecart>Écart</button></form>
                          </span>)}
                      </li>);
                  })())}
                </ul>
              </div>))}
            {doc && e.status === "en_cours" && (
              <form action={stopPathway.bind(null, id, e.id)} className="mt-2 flex items-end gap-2"><Field label="Arrêter le parcours (motif)"><input name="reason" className="rounded-lg border border-line px-2 py-1 text-sm" /></Field><Submit variant="ghost">Arrêter</Submit></form>)}
          </Card>);
      })}
    </>
  );
}
