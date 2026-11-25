"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getStaff, requireRole } from "@/lib/session";
import { str } from "@/lib/format";

const msg = (s: string) => encodeURIComponent(s);
const MGR = ["admin", "rh", "qualite"] as const;
const gerer = (c: string, q: string): never => redirect(`/formation-continue/cours/${c}/gerer?${q}`);

export async function viewLesson(course: string, lesson: string, next: string | null) {
  await getStaff();
  const { error } = await (await createClient()).rpc("course_view_lesson", { p_lesson: lesson });
  if (error) redirect(`/formation-continue/cours/${course}?lecon=${lesson}&erreur=${msg(error.message)}`);
  redirect(`/formation-continue/cours/${course}?${next ? `lecon=${next}` : "vue=quiz"}`);
}
export async function submitQuiz(course: string, total: number, f: FormData) {
  await getStaff();
  const answers = Array.from({ length: total }, (_, i) => (f.get(`q_${i}`) === null ? -1 : Number(f.get(`q_${i}`))));
  if (answers.some((a) => a < 0)) redirect(`/formation-continue/cours/${course}?vue=quiz&erreur=${msg("Répondez à toutes les questions.")}`);
  const { data, error } = await (await createClient()).rpc("course_submit", { p_course: course, p_answers: answers });
  if (error) redirect(`/formation-continue/cours/${course}?vue=quiz&erreur=${msg(error.message)}`);
  revalidatePath("/");
  redirect(`/formation-continue/cours/${course}?vue=resultat&essai=${(data as { attempt: string }).attempt}`);
}
export async function evaluate(course: string, session: string | null, back: string, f: FormData) {
  await getStaff();
  const { error } = await (await createClient()).rpc("training_evaluate", { p_course: course, p_session: session, p_rating: Number(f.get("rating")), p_useful: Number(f.get("usefulness")), p_comment: str(f.get("comment")) ?? "" });
  redirect(`${back}${back.includes("?") ? "&" : "?"}${error ? `erreur=${msg(error.message)}` : "ok=avis"}`);
}
export async function announce(course: string | null, session: string | null, back: string, f: FormData) {
  await requireRole([...MGR]);
  const { data, error } = await (await createClient()).rpc("training_announce", { p_course: course, p_session: session, p_message: str(f.get("message")) ?? "" });
  redirect(`${back}${back.includes("?") ? "&" : "?"}${error ? `erreur=${msg(error.message)}` : `ok=annonce&n=${data}`}`);
}

// ---------------------------------------------------------------- gestion d'un cours
export async function saveOnline(course: string, f: FormData) {
  await requireRole([...MGR]);
  const { error } = await (await createClient()).rpc("course_set_online", { p_course: course, p_mode: String(f.get("mode") ?? "presentiel"), p_description: str(f.get("description")) ?? "",
    p_pass: Math.min(100, Math.max(50, Number(f.get("pass_score")) || 80)), p_open: f.get("online_open") === "1" });
  gerer(course, error ? `erreur=${msg(error.message)}` : "ok=parametres");
}
export async function saveLesson(course: string, lesson: string | null, f: FormData) {
  const staff = await requireRole([...MGR]);
  const supabase = await createClient();
  const kind = String(f.get("kind") ?? "texte");
  const row: Record<string, unknown> = { title: str(f.get("title")), kind, body: str(f.get("body")), url: str(f.get("url")), minutes: Number(f.get("minutes")) || null,
    recording_id: kind === "enregistrement" ? str(f.get("recording_id")) : null };
  const file = f.get("file");
  if (kind === "document" && file instanceof File && file.size) {
    if (file.type !== "application/pdf") gerer(course, `erreur=${msg("Le document doit être un PDF.")}`);
    if (file.size > 4 * 1024 * 1024) gerer(course, `erreur=${msg("Document trop volumineux (4 Mo maximum) : compressez le PDF.")}`);
    Object.assign(row, { file_name: file.name.slice(0, 200), file_mime: file.type, file_size: file.size, file_content: `\\x${Buffer.from(await file.arrayBuffer()).toString("hex")}` });
  }
  if (lesson) {
    const { error } = await supabase.from("course_lessons").update(row).eq("id", lesson);
    gerer(course, error ? `erreur=${msg(error.message)}` : "ok=lecon");
  }
  const { data: last } = await supabase.from("course_lessons").select("position").eq("course_id", course).order("position", { ascending: false }).limit(1).maybeSingle();
  const { error } = await supabase.from("course_lessons").insert({ ...row, course_id: course, clinic_id: staff.clinic_id, position: (last?.position ?? 0) + 1 });
  gerer(course, error ? `erreur=${msg(error.message.includes("url") ? "Le lien doit commencer par https://" : error.message)}` : "ok=lecon");
}
export async function deleteLesson(course: string, lesson: string) {
  await requireRole([...MGR]);
  const { error } = await (await createClient()).from("course_lessons").delete().eq("id", lesson);
  gerer(course, error ? `erreur=${msg(error.message)}` : "ok=lecon");
}
export async function saveQuestion(course: string, id: string | null, f: FormData) {
  await requireRole([...MGR]);
  const raw = [0, 1, 2, 3, 4, 5].map((i) => String(f.get(`opt_${i}`) ?? "").trim());
  const options = raw.filter(Boolean);
  const pick = Number(f.get("correct") ?? -1);
  const correct = pick >= 0 && raw[pick] ? raw.slice(0, pick).filter(Boolean).length : -1;
  const { error } = await (await createClient()).rpc("course_question_save", { p_id: id, p_course: course, p_question: str(f.get("question")) ?? "", p_options: options,
    p_correct: correct, p_explanation: str(f.get("explanation")) ?? "" });
  gerer(course, error ? `erreur=${msg(error.message)}` : "ok=question");
}
export async function deleteQuestion(course: string, id: string) {
  await requireRole([...MGR]);
  const { error } = await (await createClient()).rpc("course_question_delete", { p_id: id });
  gerer(course, error ? `erreur=${msg(error.message)}` : "ok=question");
}
