"use server";
import { createHash } from "node:crypto";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getStaff } from "@/lib/session";
import { str } from "@/lib/format";
import { ALL_ROLES } from "@/lib/types";
import { ATTACH_MIME } from "@/lib/communication";

const msg = (s: string) => encodeURIComponent(s);
const go = (path: string, error: { message: string } | null, ok: string): never => redirect(`${path}${path.includes("?") ? "&" : "?"}${error ? `erreur=${msg(error.message)}` : `ok=${ok}`}`);
const date = (v: FormDataEntryValue | null) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v ?? "")) ? String(v) : null);
const roles = (f: FormData) => f.getAll("audience").map(String).filter((r) => (ALL_ROLES as string[]).includes(r));
/** Date et heure saisies (heure de Dakar = UTC). */
const at = (d: FormDataEntryValue | null, t: FormDataEntryValue | null) => (date(d) && /^\d{2}:\d{2}$/.test(String(t ?? "")) ? `${d}T${t}:00Z` : null);

export async function uploadAttachment(type: string, id: string, back: string, f: FormData) {
  await getStaff();
  const file = f.get("file");
  if (!(file instanceof File) || !file.size) go(back, { message: "Choisissez un fichier." }, "");
  const fl = file as File;
  if (!ATTACH_MIME.includes(fl.type)) go(back, { message: "Formats acceptés : PDF, images, Word (.docx), Excel (.xlsx)." }, "");
  if (fl.size > 5 * 1024 * 1024) go(back, { message: "Fichier trop volumineux (5 Mo maximum)." }, "");
  const buf = Buffer.from(await fl.arrayBuffer());
  const { error } = await (await createClient()).from("comm_attachments").insert({ owner_type: type, owner_id: id, file_name: fl.name.slice(0, 200), mime: fl.type, size: fl.size,
    sha256: createHash("sha256").update(buf).digest("hex"), content: `\\x${buf.toString("hex")}` });
  go(back, error, "piece");
}

// ---------------------------------------------------------------- messagerie
export async function openDirect(f: FormData) {
  await getStaff();
  const { data, error } = await (await createClient()).rpc("chat_open_direct", { p_other: str(f.get("user_id")) });
  if (error) go("/communication/messages", error, "");
  redirect(`/communication/messages/${data}`);
}
export async function createGroup(f: FormData) {
  await getStaff();
  const { data, error } = await (await createClient()).rpc("chat_create_group", { p_title: str(f.get("title")) ?? "", p_members: f.getAll("members").map(String) });
  if (error) go("/communication/messages", error, "");
  redirect(`/communication/messages/${data}`);
}
export async function openService(dept: string) {
  await getStaff();
  const { data, error } = await (await createClient()).rpc("chat_service_thread", { p_department: dept });
  if (error) go("/communication/messages", error, "");
  redirect(`/communication/messages/${data}`);
}
export async function postMessage(thread: string, f: FormData) {
  await getStaff();
  const { error } = await (await createClient()).rpc("chat_post", { p_thread: thread, p_body: String(f.get("body") ?? "") });
  revalidatePath(`/communication/messages/${thread}`);
  if (error) go(`/communication/messages/${thread}`, error, "");
  redirect(`/communication/messages/${thread}#fin`);
}

// ---------------------------------------------------------------- réunions
export async function createMeeting(f: FormData) {
  await getStaff();
  const start = at(f.get("date"), f.get("start")); const end = at(f.get("date"), f.get("end"));
  const { data, error } = await (await createClient()).rpc("meeting_create", {
    p_title: str(f.get("title")) ?? "", p_kind: String(f.get("kind") ?? "service"), p_start: start, p_end: end, p_location: str(f.get("location")) ?? "", p_link: str(f.get("online_link")) ?? "",
    p_department: str(f.get("department_id")), p_agenda: str(f.get("agenda")) ?? "", p_external: str(f.get("external")) ?? "", p_participants: f.getAll("participants").map(String), p_secretary: str(f.get("secretary")),
  });
  if (error) go("/communication/reunions?vue=nouvelle", error, "");
  const mode = String(f.get("mode") ?? "presentiel");
  if (mode !== "presentiel") await (await createClient()).from("meetings").update({ mode: ["visio", "hybride"].includes(mode) ? mode : "presentiel" }).eq("id", data);
  redirect(`/communication/reunions/${data}?ok=creee`);
}
export async function respondMeeting(id: string, response: string) {
  await getStaff();
  const { error } = await (await createClient()).rpc("meeting_respond", { p_meeting: id, p_response: response });
  go(`/communication/reunions/${id}`, error, "reponse");
}
export async function saveMinutes(id: string, publish: boolean, f: FormData) {
  await getStaff();
  const { error } = await (await createClient()).rpc("meeting_save_minutes", { p_meeting: id, p_minutes: String(f.get("minutes") ?? ""), p_present: f.getAll("present").map(String), p_publish: publish });
  go(`/communication/reunions/${id}`, error, publish ? "diffuse" : "cr");
}
export async function addAction(id: string, f: FormData) {
  const staff = await getStaff();
  const { error } = await (await createClient()).from("meeting_actions").insert({ meeting_id: id, clinic_id: staff.clinic_id, title: str(f.get("title")), owner_id: str(f.get("owner_id")), due_date: date(f.get("due_date")) });
  go(`/communication/reunions/${id}`, error, "action");
}
export async function toggleAction(meeting: string, action: string, done: boolean) {
  await getStaff();
  const { error } = await (await createClient()).from("meeting_actions").update({ status: done ? "fait" : "a_faire", done_at: done ? new Date().toISOString() : null }).eq("id", action);
  go(`/communication/reunions/${meeting}`, error, "action");
}
export async function cancelMeeting(id: string, f: FormData) {
  await getStaff();
  const { error } = await (await createClient()).rpc("meeting_cancel", { p_meeting: id, p_reason: str(f.get("reason")) ?? "" });
  go(`/communication/reunions/${id}`, error, "annulee");
}

// ---------------------------------------------------------------- courrier
export async function registerMail(f: FormData) {
  await getStaff();
  const direction = f.get("direction") === "sortant" ? "sortant" : "entrant";
  const { data, error } = await (await createClient()).rpc("mail_register", {
    p_direction: direction, p_date: date(f.get("mail_date")), p_correspondent: str(f.get("correspondent")) ?? "", p_address: str(f.get("address")) ?? "", p_subject: str(f.get("subject")) ?? "",
    p_category: String(f.get("category") ?? "administration"), p_channel: String(f.get("channel") ?? "poste"), p_ref: str(f.get("ref")) ?? "", p_confidential: f.get("confidential") === "1",
    p_urgent: f.get("urgent") === "1", p_summary: str(f.get("summary")) ?? "", p_body: String(f.get("body") ?? ""), p_reply_to: str(f.get("reply_to")),
  });
  if (error) go(`/communication/courrier?vue=${direction === "entrant" ? "enregistrer" : "rediger"}`, error, "");
  // le scan du courrier arrivé peut être joint dès l'enregistrement
  const file = f.get("file");
  if (file instanceof File && file.size) {
    const fd = new FormData(); fd.set("file", file);
    await uploadAttachment("courrier", String(data), `/communication/courrier/${data}?ok=${direction === "entrant" ? "enregistre" : "projet"}`, fd);
  }
  redirect(`/communication/courrier/${data}?ok=${direction === "entrant" ? "enregistre" : "projet"}`);
}
export async function replyMail(id: string) {
  await getStaff();
  const supabase = await createClient();
  const { data: m } = await supabase.from("mail_items").select("correspondent, correspondent_address, subject, category, number, external_ref").eq("id", id).maybeSingle();
  if (!m) go(`/communication/courrier/${id}`, { message: "Courrier introuvable" }, "");
  const { data, error } = await supabase.rpc("mail_register", {
    p_direction: "sortant", p_date: null, p_correspondent: m!.correspondent, p_address: m!.correspondent_address ?? "", p_subject: `Réponse : ${m!.subject}`, p_category: m!.category, p_channel: "poste",
    p_ref: "", p_confidential: null, p_urgent: false, p_summary: "", p_reply_to: id,
    p_body: `Objet : ${m!.subject}\nRéf. : votre courrier ${m!.external_ref ?? ""} (notre enregistrement ${m!.number})\n\nMadame, Monsieur,\n\n\n\nVeuillez agréer, Madame, Monsieur, l'expression de notre considération distinguée.`,
  });
  if (error) go(`/communication/courrier/${id}`, error, "");
  redirect(`/communication/courrier/${data}?ok=projet`);
}
export async function imputeMail(id: string, f: FormData) {
  await getStaff();
  const { error } = await (await createClient()).rpc("mail_impute", { p_mail: id, p_department: str(f.get("department_id")), p_assignee: str(f.get("assignee_id")),
    p_instruction: String(f.get("instruction") ?? "attribution"), p_due: date(f.get("due_date")), p_note: str(f.get("note")) ?? "" });
  go(`/communication/courrier/${id}`, error, "impute");
}
export async function closeMail(id: string, f: FormData) {
  await getStaff();
  const { error } = await (await createClient()).rpc("mail_close", { p_mail: id, p_note: str(f.get("note")) ?? "" });
  go(`/communication/courrier/${id}`, error, "classe");
}
export async function saveMailDraft(id: string, f: FormData) {
  await getStaff();
  const { error } = await (await createClient()).rpc("mail_save_draft", { p_mail: id, p_subject: str(f.get("subject")) ?? "", p_body: String(f.get("body") ?? ""), p_correspondent: str(f.get("correspondent")) ?? "", p_signatory: str(f.get("signatory")) ?? "" });
  go(`/communication/courrier/${id}`, error, "projet");
}
export async function submitMail(id: string, f: FormData) {
  await getStaff();
  const supabase = await createClient();
  const save = await supabase.rpc("mail_save_draft", { p_mail: id, p_subject: str(f.get("subject")) ?? "", p_body: String(f.get("body") ?? ""), p_correspondent: str(f.get("correspondent")) ?? "", p_signatory: str(f.get("signatory")) ?? "" });
  if (save.error) go(`/communication/courrier/${id}`, save.error, "");
  const { data, error } = await supabase.rpc("mail_submit", { p_mail: id });
  go(`/communication/courrier/${id}`, error, String(data));
}
export async function sendMail(id: string, f: FormData) {
  await getStaff();
  const { error } = await (await createClient()).rpc("mail_mark_sent", { p_mail: id, p_channel: String(f.get("channel") ?? "poste"), p_ref: str(f.get("ref")) ?? "" });
  go(`/communication/courrier/${id}`, error, "envoye");
}

// ---------------------------------------------------------------- notes
function noteArgs(id: string | null, f: FormData) {
  return { p_id: id, p_kind: String(f.get("kind") ?? "note_service"), p_title: str(f.get("title")) ?? "", p_body: String(f.get("body") ?? ""), p_audience: roles(f), p_department: str(f.get("department_id")),
    p_ack: f.get("require_ack") === "1", p_pinned: f.get("pinned") === "1", p_signatory: str(f.get("signatory")) ?? "", p_expires: date(f.get("expires_on")) };
}
export async function saveNote(id: string | null, f: FormData) {
  await getStaff();
  const { data, error } = await (await createClient()).rpc("note_save", noteArgs(id, f));
  if (error) go(id ? `/communication/notes/${id}` : "/communication/notes/nouvelle", error, "");
  redirect(`/communication/notes/${data}?ok=${id ? "enregistree" : "creee"}`);
}
export async function submitNote(id: string, f: FormData) {
  await getStaff();
  const supabase = await createClient();
  const save = await supabase.rpc("note_save", noteArgs(id, f));
  if (save.error) go(`/communication/notes/${id}`, save.error, "");
  const { data, error } = await supabase.rpc("note_submit", { p_note: id });
  revalidatePath("/communication");
  go(`/communication/notes/${id}`, error, String(data));
}
export async function ackNote(id: string) {
  await getStaff();
  const { error } = await (await createClient()).rpc("note_ack", { p_note: id });
  revalidatePath("/");
  go(`/communication/notes/${id}`, error, "lue");
}
export async function archiveNote(id: string) {
  await getStaff();
  const { error } = await (await createClient()).rpc("note_archive", { p_note: id });
  go(`/communication/notes/${id}`, error, "archivee");
}

// ---------------------------------------------------------------- communication externe
export async function saveExt(id: string | null, f: FormData) {
  await getStaff();
  const supabase = await createClient();
  const row = { title: str(f.get("title")), channel: String(f.get("channel") ?? "communique"), target: str(f.get("target")), planned_on: date(f.get("planned_on")), body: String(f.get("body") ?? "") };
  if (id) { const { error } = await supabase.from("ext_comms").update({ ...row, status: "redaction" }).eq("id", id); go(`/communication/externe/${id}`, error, "enregistree"); }
  const { data, error } = await supabase.from("ext_comms").insert(row).select("id").single();
  if (error) go("/communication/externe", error, "");
  redirect(`/communication/externe/${data!.id}?ok=creee`);
}
export async function submitExt(id: string) {
  await getStaff();
  const { data, error } = await (await createClient()).rpc("ext_submit", { p_id: id });
  go(`/communication/externe/${id}`, error, String(data));
}
export async function publishExt(id: string, f: FormData) {
  await getStaff();
  const reach = Number(String(f.get("reach") ?? "").replace(/\s/g, ""));
  const { error } = await (await createClient()).from("ext_comms").update({ status: "publie", published_at: new Date().toISOString(), link: str(f.get("link")), reach: Number.isFinite(reach) && reach > 0 ? Math.round(reach) : null }).eq("id", id).eq("status", "valide");
  go(`/communication/externe/${id}`, error, "publiee");
}
