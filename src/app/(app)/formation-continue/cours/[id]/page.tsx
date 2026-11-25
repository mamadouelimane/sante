import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, Field, Notice, PageHeader, Select, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr } from "@/lib/format";
import { COURSE_MODE, LESSON_KIND, youtubeEmbed } from "@/lib/cpd";
import { SimpleText } from "@/components/simple-text";
import { evaluate, submitQuiz, viewLesson } from "../actions";

export const metadata = { title: "Cours en ligne" };
type L = { id: string; position: number; title: string; kind: string; body: string | null; url: string | null; file_name: string | null; minutes: number | null; recording_id: string | null };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const me = await getStaff();
  const { id } = await params; const sp = await searchParams;
  const supabase = await createClient();
  const { data: c } = await supabase.from("training_courses").select("id, title, hours, description, mode, online_open, pass_score, validity_months").eq("id", id).maybeSingle();
  if (!c) notFound();
  const [{ data: ls }, { data: views }, { data: qs }, { data: attempts }, { data: evals }] = await Promise.all([
    supabase.from("course_lessons").select("id, position, title, kind, body, url, file_name, minutes, recording_id").eq("course_id", id).order("position"),
    supabase.from("course_lesson_views").select("lesson_id").eq("profile_id", me.id),
    supabase.from("course_questions").select("id, position, question, options").eq("course_id", id).order("position"),
    supabase.from("course_attempts").select("id, score, passed, certificate_code, created_at").eq("course_id", id).eq("profile_id", me.id).order("created_at", { ascending: false }),
    supabase.from("training_evaluations").select("id").eq("course_id", id).eq("profile_id", me.id).is("session_id", null),
  ]);
  const lessons = (ls ?? []) as L[];
  const seen = new Set((views ?? []).map((v) => v.lesson_id));
  const allSeen = lessons.every((l) => seen.has(l.id));
  const passed = (attempts ?? []).find((a) => a.passed);
  const vue = sp.vue ?? (sp.lecon ? "lecon" : passed ? "resultat" : "lecon");
  const cur = lessons.find((l) => l.id === sp.lecon) ?? lessons.find((l) => !seen.has(l.id)) ?? lessons[0];
  const next = cur ? lessons[lessons.indexOf(cur) + 1] : undefined;
  const essai = sp.essai ? (attempts ?? []).find((a) => a.id === sp.essai) : (attempts ?? [])[0];
  const { data: review } = vue === "resultat" && essai ? await supabase.rpc("course_attempt_review", { p_attempt: essai.id }) : { data: null };
  const questions = (qs ?? []) as { id: string; position: number; question: string; options: string[] }[];
  return (
    <>
      <PageHeader title={c.title} subtitle={`${COURSE_MODE[c.mode]} · ${c.hours} h${c.validity_months ? ` · à renouveler tous les ${c.validity_months} mois` : ""}`}
        actions={can(me, ["admin", "rh", "qualite"]) ? <Link className="text-sm font-semibold text-primary" href={`/formation-continue/cours/${id}/gerer`}>Gérer le cours</Link> : undefined} />
      {!c.online_open && <Notice tone="warn">Ce cours n&apos;est pas encore ouvert au personnel.</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      {sp.ok === "avis" && <Notice tone="ok">Merci pour votre avis.</Notice>}
      <div className="grid gap-6 lg:grid-cols-[280px_minmax(0,1fr)]">
        <aside>
          <Card>
            <ol className="flex flex-col gap-1 text-sm" data-lessons>
              {lessons.map((l) => (
                <li key={l.id}><Link href={`?lecon=${l.id}`} className={`flex items-start gap-2 rounded-lg px-2 py-1.5 ${vue === "lecon" && cur?.id === l.id ? "bg-primary/10 font-semibold text-primary" : "hover:bg-bg"}`}>
                  <span className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] ${seen.has(l.id) ? "bg-ok text-white" : "border border-line-strong text-muted"}`}>{seen.has(l.id) ? "✓" : l.position}</span>
                  <span>{l.title}{l.minutes ? <span className="block text-xs font-normal text-muted">{l.minutes} min</span> : null}</span></Link></li>))}
              <li className="mt-2 border-t border-line pt-2"><Link href="?vue=quiz" className={`block rounded-lg px-2 py-1.5 ${vue === "quiz" ? "bg-primary/10 font-semibold text-primary" : allSeen ? "hover:bg-bg" : "pointer-events-none text-muted"}`} data-quiz-link>
                {questions.length ? `Quiz de validation (${questions.length} questions)` : "Valider le cours"}{!allSeen && " · après les leçons"}</Link></li>
            </ol>
          </Card>
          {passed && <Card className="mt-4"><p className="text-sm text-ok" data-course-passed>Validé le {dateFr(passed.created_at)}</p><Link className="mt-2 inline-block text-sm font-semibold text-primary" href={`/formation-continue/cours/attestation/${passed.id}`}>Mon attestation</Link></Card>}
        </aside>
        <div>
          {vue === "lecon" && cur && (
            <Card title={`${cur.position}. ${cur.title}`} actions={<Badge tone="neutral">{LESSON_KIND[cur.kind]}</Badge>}>
              <div data-lesson={cur.kind}>
                {cur.kind === "texte" && cur.body && <SimpleText text={cur.body} />}
                {cur.kind === "video" && (youtubeEmbed(cur.url) ? <iframe src={youtubeEmbed(cur.url)!} className="aspect-video w-full rounded-lg" allow="fullscreen; picture-in-picture" title={cur.title} /> : cur.url ? <video controls className="w-full rounded-lg" src={cur.url} /> : null)}
                {cur.kind === "document" && <><iframe src={`/api/formation/lecons/${cur.id}`} className="h-[70vh] w-full rounded-lg border border-line" title={cur.title} /><a className="mt-2 inline-block text-sm text-primary underline" href={`/api/formation/lecons/${cur.id}`} target="_blank" rel="noreferrer">Ouvrir {cur.file_name}</a></>}
                {cur.kind === "enregistrement" && <video controls preload="metadata" className="w-full rounded-lg bg-black" src={`/api/formation/lecons/${cur.id}`} />}
                {cur.kind === "lien" && cur.url && <a className="font-semibold text-primary underline" href={cur.url} target="_blank" rel="noreferrer">Ouvrir la ressource</a>}
                {cur.kind !== "texte" && cur.body && <div className="mt-4"><SimpleText text={cur.body} /></div>}
              </div>
              <form action={viewLesson.bind(null, id, cur.id, next?.id ?? null)} className="mt-6 flex justify-end">
                <Submit data-lesson-done>{next ? "J'ai terminé · leçon suivante" : questions.length ? "J'ai terminé · passer au quiz" : "J'ai terminé"}</Submit>
              </form>
            </Card>)}
          {vue === "quiz" && (!allSeen ? <Notice tone="info">Consultez toutes les leçons avant la validation.</Notice> : (
            <Card title={questions.length ? `Quiz de validation · réussite à partir de ${c.pass_score} %` : "Valider le cours"}>
              <form action={submitQuiz.bind(null, id, questions.length)} className="flex flex-col gap-5" data-quiz>
                {questions.map((q, i) => (
                  <fieldset key={q.id} data-question={i}><legend className="mb-2 font-semibold">{i + 1}. {q.question}</legend>
                    <div className="flex flex-col gap-1.5">{q.options.map((o, k) => <label key={k} className="flex items-start gap-2 rounded-lg border border-line px-3 py-2 text-sm hover:bg-bg"><input type="radio" name={`q_${i}`} value={k} className="mt-0.5" />{o}</label>)}</div>
                  </fieldset>))}
                <div><Submit data-submit-quiz>{questions.length ? "Valider mes réponses" : "Valider le cours"}</Submit></div>
              </form>
            </Card>))}
          {vue === "resultat" && essai && (
            <div className="flex flex-col gap-4">
              <div className={`rounded-[var(--radius-card)] border p-5 ${essai.passed ? "border-ok/40 bg-ok-soft" : "border-warn/40 bg-warn-soft"}`} data-result={essai.passed ? "reussi" : "echec"}>
                <div className="font-[family-name:var(--font-display)] text-2xl font-bold">{essai.score !== null ? `${essai.score} %` : "Cours validé"}</div>
                <p className="text-sm">{essai.passed ? `Réussi : attestation n° ${essai.certificate_code}.` : `Il faut ${c.pass_score} % pour valider. Relisez les leçons et réessayez.`}</p>
                <div className="mt-2 flex gap-3 text-sm">{essai.passed ? <Link className="font-semibold text-primary" href={`/formation-continue/cours/attestation/${essai.id}`}>Voir l&apos;attestation</Link> : <Link className="font-semibold text-primary" href="?vue=quiz">Réessayer</Link>}</div>
              </div>
              {(review ?? []).length > 0 && (
                <Card title="Correction">
                  <ol className="flex flex-col gap-3 text-sm" data-review>
                    {((review ?? []) as { q_position: number; question: string; options: string[]; answer: number; correct: number; explanation: string | null }[]).map((r) => (
                      <li key={r.q_position}><div className="font-semibold">{r.question}</div>
                        <div className={r.answer === r.correct ? "text-ok" : "text-danger"}>{r.answer === r.correct ? "✓" : "✗"} Votre réponse : {r.options[r.answer] ?? "—"}</div>
                        {r.answer !== r.correct && essai.passed && <div>Bonne réponse : {r.options[r.correct]}</div>}
                        {r.explanation && essai.passed && <div className="text-muted">{r.explanation}</div>}</li>))}
                  </ol>
                </Card>)}
              {essai.passed && (evals ?? []).length === 0 && (
                <Card title="Votre avis sur ce cours">
                  <form action={evaluate.bind(null, id, null, `/formation-continue/cours/${id}?vue=resultat`)} className="grid gap-3 sm:grid-cols-2" data-evaluate>
                    <Field label="Satisfaction générale"><Select name="rating" defaultValue="4">{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} / 5</option>)}</Select></Field>
                    <Field label="Utilité pour votre pratique"><Select name="usefulness" defaultValue="4">{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} / 5</option>)}</Select></Field>
                    <Field label="Commentaire" className="sm:col-span-2"><Textarea name="comment" rows={2} /></Field>
                    <div><Submit variant="secondary">Envoyer mon avis</Submit></div>
                  </form>
                </Card>)}
            </div>)}
        </div>
      </div>
    </>
  );
}
