"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";

const err = (m: string): never => redirect(`/sante-mentale?erreur=${encodeURIComponent(m)}`);

export async function recordFollowupContact(id: string, form: FormData) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const params = new URLSearchParams({ relance: id });
  if (form.get("verified") !== "on") {
    params.set("erreur", "Confirmez la vérification du destinataire et de son autorisation.");
    redirect(`/sante-mentale?${params}`);
  }
  const db = await createClient();
  const { error } = await db.from("mh_followup_contacts").insert({
    followup_id: id, channel: str(form.get("channel")), recipient: str(form.get("recipient")),
    outcome: str(form.get("outcome")), next_attempt: str(form.get("next_attempt")),
  });
  if (error) params.set("erreur", "La relance n’a pas pu être enregistrée.");
  else params.set("ok", "relance");
  redirect(`/sante-mentale?${params}`);
}

async function patientId(f: FormData) {
  const supabase = await createClient();
  const { data } = await supabase.from("patients").select("id").eq("file_number", (str(f.get("file")) ?? "").toUpperCase()).maybeSingle();
  if (!data) err("Numéro de dossier introuvable.");
  return { supabase, pid: data!.id as string };
}

export async function screen(f: FormData) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const { supabase, pid } = await patientId(f);
  const tool = f.get("tool") === "gad7" ? "gad7" : "phq9";
  const n = tool === "phq9" ? 9 : 7;
  const items = Array.from({ length: n }, (_, i) => Number(f.get(`q${i}`)));
  if (items.some((x) => !Number.isInteger(x))) err("Répondez à toutes les questions.");
  const { data, error } = await supabase.rpc("record_mh_assessment", { p_patient: pid, p_tool: tool, p_items: items, p_safety: str(f.get("safety")) });
  if (error) err(error.message);
  const r = data as { score: number; severity: string; suicide_risk: boolean };
  revalidatePath("/sante-mentale");
  redirect(`/sante-mentale?outil=${tool}&score=${r.score}&gravite=${r.severity}${r.suicide_risk ? "&risque=1" : ""}`);
}

export async function saveFollowup(f: FormData) {
  await requireRole(["admin", "medecin"]);
  const { supabase, pid } = await patientId(f);
  const { error } = await supabase.rpc("save_mh_followup", { p_patient: pid, p_condition: String(f.get("condition")), p_treatment: str(f.get("treatment")), p_next: str(f.get("next")), p_status: String(f.get("status") ?? "actif") });
  if (error) err(error.message);
  revalidatePath("/sante-mentale");
  redirect("/sante-mentale?ok=suivi");
}

// ---------------------------------------------------------------- lot 114
export async function screenSuicide(f: FormData) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const { supabase, pid } = await patientId(f);
  const answers = [1, 2, 3, 4, 5, 6].map((i) => f.get(`c${i}`) === "oui");
  const { data, error } = await supabase.rpc("record_cssrs", { p_patient: pid, p_answers: answers, p_measures: str(f.get("measures")) });
  if (error) err(error.message);
  revalidatePath("/sante-mentale");
  redirect(`/sante-mentale?cssrs=${(data as { level: string }).level}`);
}
const C = "/sante-mentale/contention";
const cerr = (m: string): never => redirect(`${C}?erreur=${encodeURIComponent(m)}`);
export async function startRestraint(f: FormData) {
  await requireRole(["admin", "medecin"]);
  const supabase = await createClient();
  const { data: p } = await supabase.from("patients").select("id").eq("file_number", (str(f.get("file")) ?? "").toUpperCase()).maybeSingle();
  if (!p) cerr("Numéro de dossier introuvable.");
  const { error } = await supabase.rpc("mh_restraint_start", { p_patient: p!.id, p_kind: String(f.get("kind") ?? ""), p_reason: str(f.get("reason")) ?? "", p_alternatives: str(f.get("alternatives")) ?? "" });
  if (error) cerr(error.message);
  revalidatePath(C); redirect(`${C}?ok=debut`);
}
export async function checkRestraint(id: string, f: FormData) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const { error } = await (await createClient()).rpc("mh_restraint_check", { p_id: id, p_obs: str(f.get("obs")) ?? "", p_needs: f.get("needs") === "on" });
  if (error) cerr(error.message);
  revalidatePath(C); redirect(`${C}?ok=surveillance`);
}
export async function renewRestraint(id: string, f: FormData) {
  await requireRole(["admin", "medecin"]);
  const { error } = await (await createClient()).rpc("mh_restraint_renew", { p_id: id, p_reason: str(f.get("reason")) ?? "" });
  if (error) cerr(error.message);
  revalidatePath(C); redirect(`${C}?ok=renouvellement`);
}
export async function endRestraint(id: string, f: FormData) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const { error } = await (await createClient()).rpc("mh_restraint_end", { p_id: id, p_note: str(f.get("note")) });
  if (error) cerr(error.message);
  revalidatePath(C); redirect(`${C}?ok=fin`);
}
