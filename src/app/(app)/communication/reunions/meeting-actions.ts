"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { getStaff, requireRole } from "@/lib/session";
import { str } from "@/lib/format";
import { aiCall } from "@/lib/ai-gateway";
import { readAll, removePaths } from "@/lib/recordings";

const msg = (s: string) => encodeURIComponent(s);
const pvPath = (m: string) => `/communication/reunions/${m}/pv`;
const back = (path: string, error: { message: string } | null, ok: string): never => redirect(`${path}?${error ? `erreur=${msg(error.message)}` : `ok=${ok}`}`);

// ---------------------------------------------------------------- enregistrements (appelés depuis l'enregistreur)
export async function startRecording(meeting: string, kind: "audio" | "video", source: "salle" | "visio" | "import", mime: string, file: string | null, informed: boolean) {
  await getStaff();
  const { data, error } = await (await createClient()).rpc("recording_start", { p_meeting: meeting, p_kind: kind, p_source: source, p_mime: mime, p_file: file ?? "", p_informed: informed });
  return error ? { error: error.message } : { id: String(data) };
}
export async function finishRecording(meeting: string, id: string, seconds: number | null) {
  await getStaff();
  const { error } = await (await createClient()).rpc("recording_finish", { p_recording: id, p_duration: seconds === null ? null : Math.round(seconds) });
  revalidatePath(`/communication/reunions/${meeting}`);
  return error ? { error: error.message } : { ok: true };
}
export async function deleteRecording(meeting: string, id: string) {
  await getStaff();
  const { data, error } = await (await createClient()).rpc("recording_delete", { p_recording: id });
  if (!error) await removePaths(createServiceClient(), ((data ?? []) as unknown as string[]).filter(Boolean));
  back(`/communication/reunions/${meeting}`, error, "enregistrement_supprime");
}
export async function setMeetingMode(meeting: string, f: FormData) {
  await getStaff();
  const mode = String(f.get("mode") ?? "presentiel");
  const { error } = await (await createClient()).from("meetings").update({ mode: ["presentiel", "visio", "hybride"].includes(mode) ? mode : "presentiel" }).eq("id", meeting);
  back(`/communication/reunions/${meeting}`, error, "mode");
}
export async function setRetention(f: FormData) {
  const staff = await requireRole(["admin"]);
  const days = Math.min(3650, Math.max(30, Number(f.get("days")) || 365));
  const { error } = await createServiceClient().from("clinics").update({ recording_retention_days: days }).eq("id", staff.clinic_id);
  redirect(`/communication/reunions?${error ? `erreur=${msg(error.message)}` : "ok=conservation"}`);
}

// ---------------------------------------------------------------- procès-verbal
export async function initPv(meeting: string) {
  await getStaff();
  const { error } = await (await createClient()).rpc("pv_init", { p_meeting: meeting });
  if (error) back(`/communication/reunions/${meeting}`, error, "");
  redirect(pvPath(meeting));
}
export async function savePv(meeting: string, pv: string, f: FormData) {
  await getStaff();
  const t = (k: string) => (/^\d{2}:\d{2}$/.test(String(f.get(k) ?? "")) ? String(f.get(k)) : null);
  const q = Number(f.get("quorum_required"));
  const { error } = await (await createClient()).from("meeting_pv").update({
    instance: str(f.get("instance")) ?? "Réunion", opened_at: t("opened_at"), closed_at: t("closed_at"), quorum_required: Number.isFinite(q) && String(f.get("quorum_required") ?? "") !== "" ? Math.max(0, Math.round(q)) : null,
    president_id: str(f.get("president_id")), secretary_id: str(f.get("secretary_id")), preamble: str(f.get("preamble")), conclusion: str(f.get("conclusion")),
  }).eq("id", pv);
  back(pvPath(meeting), error, "enregistre");
}
function itemRow(f: FormData) {
  const n = (k: string) => { const v = String(f.get(k) ?? "").trim(); return v === "" ? null : Math.max(0, Math.round(Number(v)) || 0); };
  const kind = String(f.get("decision_kind") ?? "information");
  return { title: str(f.get("title")) ?? "Point", discussion: str(f.get("discussion")), decision: str(f.get("decision")), decision_kind: ["information", "decision", "recommandation", "vote"].includes(kind) ? kind : "information",
    votes_for: kind === "vote" ? n("votes_for") : null, votes_against: kind === "vote" ? n("votes_against") : null, votes_abstain: kind === "vote" ? n("votes_abstain") : null };
}
export async function saveItem(meeting: string, item: string, f: FormData) {
  await getStaff();
  const { error } = await (await createClient()).from("meeting_pv_items").update(itemRow(f)).eq("id", item);
  back(pvPath(meeting), error, "point");
}
export async function addItem(meeting: string, pv: string, f: FormData) {
  const staff = await getStaff();
  const supabase = await createClient();
  const { data: last } = await supabase.from("meeting_pv_items").select("position").eq("pv_id", pv).order("position", { ascending: false }).limit(1).maybeSingle();
  const { error } = await supabase.from("meeting_pv_items").insert({ ...itemRow(f), pv_id: pv, clinic_id: staff.clinic_id, position: (last?.position ?? 0) + 1 });
  back(pvPath(meeting), error, "point");
}
export async function removeItem(meeting: string, item: string) {
  await getStaff();
  const { error } = await (await createClient()).from("meeting_pv_items").delete().eq("id", item);
  back(pvPath(meeting), error, "point");
}
export async function submitPv(meeting: string, pv: string) {
  await getStaff();
  const { error } = await (await createClient()).rpc("pv_submit", { p_pv: pv });
  back(pvPath(meeting), error, "soumis");
}
export async function signPv(meeting: string, pv: string) {
  await getStaff();
  const { data, error } = await (await createClient()).rpc("pv_sign", { p_pv: pv });
  back(pvPath(meeting), error, data === "signe" ? "signe" : "signature");
}
export async function reopenPv(meeting: string, pv: string) {
  await getStaff();
  const { error } = await (await createClient()).rpc("pv_reopen", { p_pv: pv });
  back(pvPath(meeting), error, "rouvert");
}

const AI_MAX = 14 * 1024 * 1024;
/** Projet de délibérations à partir de l'enregistrement audio (IA, si activée) : le secrétaire relit tout. */
export async function aiDraftPv(meeting: string, pv: string, f: FormData) {
  await getStaff();
  const supabase = await createClient();
  const rec = String(f.get("recording_id") ?? "");
  const [{ data: r }, { data: items }, { data: m }] = await Promise.all([
    supabase.from("meeting_recordings").select("id, mime, size, kind, status").eq("id", rec).maybeSingle(),
    supabase.from("meeting_pv_items").select("id, position, title, discussion, decision").eq("pv_id", pv).order("position"),
    supabase.from("meetings").select("title, agenda").eq("id", meeting).maybeSingle(),
  ]);
  if (!r || r.status !== "termine") back(pvPath(meeting), { message: "Enregistrement introuvable ou en cours." }, "");
  if (r!.kind !== "audio" || r!.size > AI_MAX) back(pvPath(meeting), { message: "La proposition automatique porte sur un enregistrement audio de moins de 14 Mo (environ une heure enregistrée dans Gravity)." }, "");
  const audio = await readAll(createServiceClient(), r!.id);
  const points = (items ?? []).map((i) => `${i.position}. ${i.title}`).join("\n") || m?.agenda || "";
  const res = await aiCall(supabase, "reunion", {
    system: "Tu es secrétaire de séance dans un hôpital. Tu rédiges en français administratif sobre, à la troisième personne, sans inventer : si un point n'est pas abordé dans l'enregistrement, laisse ses champs vides. Ne cite aucun patient.",
    prompt: `Réunion : ${m?.title ?? ""}\nOrdre du jour :\n${points}\n\nÀ partir de l'enregistrement joint, rédige pour chaque point de l'ordre du jour la synthèse des échanges (« deliberation ») et la décision prise (« decision »), puis les autres points abordés. Réponds en JSON : {"points":[{"titre":"…","deliberation":"…","decision":"…"}]}.`,
    media: { mime: r!.mime.split(";")[0], data: audio }, json: true,
  });
  if (!res.ok) back(pvPath(meeting), { message: res.error }, "");
  let parsed: { points?: { titre?: string; deliberation?: string; decision?: string }[] } = {};
  try { parsed = JSON.parse((res as { text: string }).text.replace(/^```(json)?|```$/g, "")); } catch { back(pvPath(meeting), { message: "Réponse de l'IA illisible : réessayez." }, ""); }
  const staff = await getStaff();
  const list = items ?? [];
  let pos = list.reduce((x, i) => Math.max(x, i.position), 0);
  for (const [k, p] of (parsed.points ?? []).entries()) {
    const target = list.find((i) => i.title.toLowerCase() === (p.titre ?? "").toLowerCase()) ?? (k < list.length ? list[k] : undefined);
    if (target) {
      await supabase.from("meeting_pv_items").update({ discussion: target.discussion || p.deliberation || null, decision: target.decision || p.decision || null }).eq("id", target.id);
    } else if (p.titre) {
      await supabase.from("meeting_pv_items").insert({ pv_id: pv, clinic_id: staff.clinic_id, position: ++pos, title: p.titre, discussion: p.deliberation || null, decision: p.decision || null });
    }
  }
  back(pvPath(meeting), null, "ia");
}
