import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, Field, Input, Notice, PageHeader, Select, Table, Td, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr } from "@/lib/format";
import { COURSE_MODE, LESSON_KIND } from "@/lib/cpd";
import { announce, deleteLesson, deleteQuestion, saveLesson, saveOnline, saveQuestion } from "../../actions";

export const metadata = { title: "Gérer un cours" };
const OK: Record<string, string> = { parametres: "Paramètres enregistrés.", lecon: "Leçon enregistrée.", question: "Question enregistrée.", annonce: "Annonce envoyée." };

function LessonFields({ l, recs }: { l?: { title: string; kind: string; body: string | null; url: string | null; minutes: number | null; recording_id: string | null }; recs: { id: string; label: string }[] }) {
  return (<>
    <Field label="Titre" className="sm:col-span-2"><Input name="title" required defaultValue={l?.title ?? ""} /></Field>
    <Field label="Type"><Select name="kind" defaultValue={l?.kind ?? "texte"}>{Object.entries(LESSON_KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
    <Field label="Durée (min)"><Input name="minutes" inputMode="numeric" defaultValue={l?.minutes ?? ""} /></Field>
    <Field label="Lien (vidéo YouTube ou ressource)" className="sm:col-span-2"><Input name="url" type="url" defaultValue={l?.url ?? ""} placeholder="https://" /></Field>
    <Field label="Enregistrement d'une formation" className="sm:col-span-2"><Select name="recording_id" defaultValue={l?.recording_id ?? ""}><option value="">—</option>{recs.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}</Select></Field>
    <Field label="Document PDF (4 Mo maximum)" className="sm:col-span-2"><Input type="file" name="file" accept="application/pdf" /></Field>
    <Field label="Texte de la leçon" className="sm:col-span-4"><Textarea name="body" rows={6} defaultValue={l?.body ?? ""} className="font-mono text-sm" /></Field>
  </>);
}

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "rh", "qualite"]);
  const { id } = await params; const sp = await searchParams;
  const supabase = await createClient();
  const { data: c } = await supabase.from("training_courses").select("id, title, mode, description, pass_score, online_open, mandatory_roles").eq("id", id).maybeSingle();
  if (!c) notFound();
  const [{ data: ls }, { data: qs }, { data: att }, { data: ev }, { data: recs }] = await Promise.all([
    supabase.from("course_lessons").select("id, position, title, kind, body, url, minutes, recording_id, file_name").eq("course_id", id).order("position"),
    supabase.rpc("course_questions_full", { p_course: id }),
    supabase.from("course_attempts").select("profile_id, score, passed").eq("course_id", id),
    supabase.from("training_evaluations").select("rating, usefulness, comment, created_at").eq("course_id", id).order("created_at", { ascending: false }),
    supabase.from("meeting_recordings").select("id, started_at, meeting:meetings(title, kind)").eq("status", "termine").order("started_at", { ascending: false }).limit(100),
  ]);
  const recOpts = ((recs ?? []) as unknown as { id: string; started_at: string; meeting: { title: string; kind: string } | null }[]).map((r) => ({ id: r.id, label: `${r.meeting?.title ?? "Réunion"} · ${dateTimeFr(r.started_at)}` }));
  const learners = new Set((att ?? []).map((a) => a.profile_id)).size;
  const passedN = new Set((att ?? []).filter((a) => a.passed).map((a) => a.profile_id)).size;
  const scores = (att ?? []).filter((a) => a.score !== null).map((a) => a.score as number);
  const avg = (k: "rating" | "usefulness") => ((ev ?? []).length ? ((ev ?? []).reduce((s, e) => s + e[k], 0) / (ev ?? []).length).toFixed(1).replace(".", ",") : "—");
  const questions = (qs ?? []) as { id: string; q_position: number; question: string; options: string[]; correct: number; explanation: string | null }[];
  return (
    <>
      <PageHeader title={`Gérer : ${c.title}`} subtitle="Leçons, quiz de validation, publication et annonce au personnel" actions={<Link className="text-sm font-semibold text-primary" href={`/formation-continue/cours/${id}`}>Voir comme un apprenant</Link>} />
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}{sp.ok === "annonce" && sp.n ? ` ${sp.n} agent(s) prévenu(s).` : ""}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="mb-6 grid gap-3 sm:grid-cols-4" data-course-stats>
        {[["Apprenants", learners], ["Validés", passedN], ["Score moyen", scores.length ? `${Math.round(scores.reduce((a, b) => a + b, 0) / scores.length)} %` : "—"], ["Satisfaction", `${avg("rating")} / 5`]].map(([l, v]) => (
          <div key={String(l)} className="rounded-[var(--radius-card)] border border-line bg-surface p-4"><div className="font-[family-name:var(--font-display)] text-2xl font-bold tabular-nums">{v}</div><div className="text-sm text-muted">{l}</div></div>))}
      </div>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-6">
          <Card title={`Leçons (${(ls ?? []).length})`}>
            <ol className="flex flex-col gap-3">
              {(ls ?? []).map((l) => (
                <li key={l.id}><details className="rounded-[12px] border border-line p-3">
                  <summary className="cursor-pointer text-sm"><b>{l.position}. {l.title}</b> · <span className="text-muted">{LESSON_KIND[l.kind]}{l.file_name ? ` · ${l.file_name}` : ""}</span></summary>
                  <form action={saveLesson.bind(null, id, l.id)} className="mt-3 grid gap-2 sm:grid-cols-4"><LessonFields l={l} recs={recOpts} />
                    <div className="flex gap-2 sm:col-span-4"><Submit variant="secondary">Enregistrer</Submit><Submit variant="ghost" formAction={deleteLesson.bind(null, id, l.id)}>Supprimer</Submit></div></form>
                </details></li>))}
            </ol>
            <form action={saveLesson.bind(null, id, null)} className="mt-4 grid gap-2 border-t border-line pt-4 sm:grid-cols-4" data-lesson-form>
              <p className="text-sm font-semibold sm:col-span-4">Nouvelle leçon</p><LessonFields recs={recOpts} />
              <div><Submit>Ajouter la leçon</Submit></div>
            </form>
          </Card>
          <Card title={`Quiz de validation (${questions.length} questions)`}>
            <ol className="flex flex-col gap-3 text-sm" data-questions>
              {questions.map((q) => (
                <li key={q.id} className="rounded-[12px] border border-line p-3">
                  <div className="flex justify-between gap-2"><b>{q.q_position}. {q.question}</b><form action={deleteQuestion.bind(null, id, q.id)}><button className="text-xs text-danger underline">Retirer</button></form></div>
                  <ul className="mt-1">{q.options.map((o, k) => <li key={k} className={k === q.correct ? "font-semibold text-ok" : ""}>{k === q.correct ? "✓ " : "· "}{o}</li>)}</ul>
                  {q.explanation && <p className="mt-1 text-muted">{q.explanation}</p>}
                </li>))}
            </ol>
            <form action={saveQuestion.bind(null, id, null)} className="mt-4 flex flex-col gap-2 border-t border-line pt-4" data-question-form>
              <Field label="Question"><Input name="question" required /></Field>
              <p className="text-xs text-muted">Réponses proposées : cochez la bonne.</p>
              {[0, 1, 2, 3].map((i) => <label key={i} className="flex items-center gap-2"><input type="radio" name="correct" value={i} required={i === 0} aria-label={`Bonne réponse ${i + 1}`} /><Input name={`opt_${i}`} placeholder={`Réponse ${i + 1}`} /></label>)}
              <Field label="Explication (affichée après réussite)"><Input name="explanation" /></Field>
              <div><Submit variant="secondary">Ajouter la question</Submit></div>
            </form>
          </Card>
        </div>
        <div className="flex flex-col gap-6">
          <Card title="Publication">
            <form action={saveOnline.bind(null, id)} className="flex flex-col gap-3" data-online-form>
              <Field label="Mode"><Select name="mode" defaultValue={c.mode}>{Object.entries(COURSE_MODE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
              <Field label="Présentation"><Textarea name="description" rows={3} defaultValue={c.description ?? ""} /></Field>
              <Field label="Seuil de réussite du quiz (%)"><Input name="pass_score" inputMode="numeric" defaultValue={String(c.pass_score)} /></Field>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="online_open" value="1" defaultChecked={c.online_open} /> Ouvert au personnel</label>
              <Submit>Enregistrer</Submit>
              <p className="text-xs text-muted">À la première ouverture, les métiers pour qui la formation est obligatoire ({(c.mandatory_roles as string[]).length ? (c.mandatory_roles as string[]).length + " métier(s)" : "tout le personnel"}) sont prévenus.</p>
            </form>
          </Card>
          <Card title="Annoncer">
            <form action={announce.bind(null, id, null, `/formation-continue/cours/${id}/gerer`)} className="flex flex-col gap-2" data-announce>
              <Textarea name="message" rows={2} placeholder="Ex. À valider avant le 31 décembre." aria-label="Message" />
              <Submit variant="secondary">Prévenir les agents concernés</Submit>
            </form>
          </Card>
          <Card title="Avis des apprenants">
            <p className="text-sm">Satisfaction {avg("rating")} / 5 · utilité {avg("usefulness")} / 5</p>
            <Table head={["Note", "Commentaire"]} empty="Aucun avis.">
              {(ev ?? []).filter((e) => e.comment).slice(0, 10).map((e, i) => <tr key={i}><Td><Badge tone="neutral">{e.rating}/5</Badge></Td><Td className="text-sm">{e.comment}</Td></tr>)}
            </Table>
          </Card>
        </div>
      </div>
    </>
  );
}
