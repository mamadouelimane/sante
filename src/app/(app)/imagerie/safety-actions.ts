"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";
import { MRI_QUESTIONS } from "@/lib/imaging-safety";

const msg = (s: string) => encodeURIComponent(s);
const back = (id: string, q: string) => redirect(`/imagerie/${id}?${q}`);

/** Questionnaire de sécurité IRM, relu et signé par le patient. */
export async function saveMriScreening(id: string, f: FormData) {
  await requireRole(["admin", "imagerie", "medecin", "infirmier"]);
  const supabase = await createClient();
  const items: Record<string, string> = {};
  for (const q of MRI_QUESTIONS) items[q.key] = String(f.get(`q_${q.key}`) ?? "");
  const w = Number(String(f.get("weight_kg") ?? "").replace(",", "."));
  const { data, error } = await supabase.rpc("mri_screen", {
    p_order: id, p_items: items, p_details: str(f.get("implant_details")), p_weight: Number.isFinite(w) && w > 0 ? w : null, p_signed: f.get("signed") === "1",
  });
  if (error) back(id, `erreur=${msg(error.message)}`);
  revalidatePath(`/imagerie/${id}`);
  back(id, `ok=${data === "apte" ? "irm_apte" : "irm_avis"}`);
}

export async function decideMri(id: string, f: FormData) {
  await requireRole(["admin", "medecin"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("mri_decide", { p_order: id, p_result: String(f.get("result") ?? ""), p_note: str(f.get("note")) });
  if (error) back(id, `erreur=${msg(error.message)}`);
  revalidatePath(`/imagerie/${id}`);
  back(id, "ok=irm_decision");
}

/** Protocole fixé par le radiologue (pertinence vérifiée, séquences, injection). */
export async function saveProtocol(id: string, f: FormData) {
  const staff = await requireRole(["admin", "medecin"]);
  const supabase = await createClient();
  const protocol = str(f.get("protocol"));
  if (!protocol) back(id, `erreur=${msg("Décrivez le protocole.")}`);
  const { error } = await supabase.from("imaging_orders").update({ protocol, protocoled_by: staff.id, protocoled_at: new Date().toISOString() }).eq("id", id);
  if (error) back(id, `erreur=${msg(error.message)}`);
  revalidatePath(`/imagerie/${id}`);
  back(id, "ok=protocole");
}

export async function recordReaction(id: string, f: FormData) {
  await requireRole(["admin", "imagerie", "medecin", "infirmier"]);
  const supabase = await createClient();
  const r = str(f.get("reaction"));
  if (!r) back(id, `erreur=${msg("Décrivez la réaction (grade, signes, traitement).")}`);
  const { error } = await supabase.from("imaging_orders").update({ contrast_reaction: r }).eq("id", id);
  if (error) back(id, `erreur=${msg(error.message)}`);
  revalidatePath(`/imagerie/${id}`);
  back(id, "ok=reaction");
}

export async function criticalCall(id: string, callId: string, f: FormData) {
  await requireRole(["admin", "imagerie", "medecin"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("imaging_critical_call", {
    p_call: callId, p_status: String(f.get("status") ?? "appele"), p_recipient: str(f.get("recipient")), p_read_back: f.get("read_back") === "1", p_note: str(f.get("note")),
  });
  if (error) back(id, `erreur=${msg(error.message)}`);
  revalidatePath(`/imagerie/${id}`);
  back(id, "ok=appel");
}

/** Double lecture / revue par les pairs (RADPEER). */
export async function peerReview(id: string, f: FormData) {
  const staff = await requireRole(["admin", "medecin"]);
  const supabase = await createClient();
  const score = String(f.get("score") ?? "");
  const comment = str(f.get("comment"));
  if (!["1", "2a"].includes(score) && !comment) back(id, `erreur=${msg("Écart de lecture : commentaire obligatoire.")}`);
  const { data: o } = await supabase.from("imaging_orders").select("validated_by, status").eq("id", id).single();
  if (o?.status !== "validee") back(id, `erreur=${msg("La relecture porte sur un compte rendu validé.")}`);
  if (o?.validated_by === staff.id) back(id, `erreur=${msg("La relecture doit être faite par un autre radiologue que le signataire.")}`);
  const { error } = await supabase.from("imaging_peer_reviews").insert({ clinic_id: staff.clinic_id, order_id: id, reviewer: staff.id, score, comment });
  if (error) back(id, `erreur=${msg(error.code === "23505" ? "Vous avez déjà relu cet examen." : error.message)}`);
  revalidatePath(`/imagerie/${id}`);
  back(id, "ok=relecture");
}

export async function followupStatus(fid: string, f: FormData) {
  await requireRole(["admin", "imagerie", "medecin"]);
  const supabase = await createClient();
  const status = String(f.get("status") ?? "");
  const note = str(f.get("note"));
  if (status === "non_necessaire" && !note) redirect(`/imagerie/suivis?erreur=${msg("Indiquez pourquoi le suivi n'est plus nécessaire.")}`);
  const { error } = await supabase.from("imaging_followups").update({ status, note }).eq("id", fid);
  if (error) redirect(`/imagerie/suivis?erreur=${msg(error.message)}`);
  revalidatePath("/imagerie/suivis");
  redirect("/imagerie/suivis?ok=1");
}

export async function runRelances() {
  await requireRole(["admin", "imagerie", "medecin"]);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("imaging_relances");
  if (error) redirect(`/imagerie/suivis?erreur=${msg(error.message)}`);
  redirect(`/imagerie/suivis?relances=${data ?? 0}`);
}

export async function saveDevice(f: FormData) {
  const staff = await requireRole(["admin", "imagerie"]);
  const supabase = await createClient();
  const id = str(f.get("id"));
  const row = { name: str(f.get("name")), modality: String(f.get("modality") ?? "radiographie"), room: str(f.get("room")),
    opens: str(f.get("opens")) ?? "08:00", closes: str(f.get("closes")) ?? "18:00", active: f.get("active") !== "0" };
  if (!row.name) redirect(`/imagerie/planning?erreur=${msg("Nom de l'appareil obligatoire.")}`);
  const { error } = id ? await supabase.from("imaging_devices").update(row).eq("id", id) : await supabase.from("imaging_devices").insert({ ...row, clinic_id: staff.clinic_id });
  if (error) redirect(`/imagerie/planning?erreur=${msg(error.message)}`);
  revalidatePath("/imagerie/planning");
  redirect("/imagerie/planning?ok=1");
}

export async function saveDrl(f: FormData) {
  const staff = await requireRole(["admin", "imagerie"]);
  const supabase = await createClient();
  const value = Number(String(f.get("value") ?? "").replace(",", "."));
  const metric = String(f.get("metric") ?? "");
  if (!str(f.get("exam_pattern")) || !(value > 0)) redirect(`/imagerie/doses?erreur=${msg("Examen et valeur obligatoires.")}`);
  const { error } = await supabase.from("imaging_drl").upsert({ clinic_id: staff.clinic_id, exam_pattern: str(f.get("exam_pattern")), metric, value,
    unit: metric === "dap" ? "Gy·cm²" : metric === "ctdivol" ? "mGy" : "mGy·cm", source: str(f.get("source")) }, { onConflict: "clinic_id,exam_pattern,metric" });
  if (error) redirect(`/imagerie/doses?erreur=${msg(error.message)}`);
  revalidatePath("/imagerie/doses");
  redirect("/imagerie/doses?ok=1");
}
