"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";

const enc = encodeURIComponent;
const D = "/dialyse";

export async function enroll(f: FormData) {
  await requireRole(["admin", "medecin"]);
  const supabase = await createClient();
  const file = String(f.get("file") ?? "").trim().toUpperCase();
  const { data: p } = await supabase.from("patients").select("id").ilike("file_number", file).maybeSingle();
  if (!p) redirect(`${D}?vue=patients&erreur=${enc("Numéro de dossier introuvable.")}`);
  const days = f.getAll("days").length;
  if (days < 1 || days > 6) redirect(`${D}?vue=patients&erreur=${enc("Choisissez de 1 à 6 jours de dialyse par semaine.")}`);
  const { error } = await supabase.rpc("enroll_dialysis", {
    p_patient: p!.id, p_access: String(f.get("access") ?? "fav"), p_access_date: str(f.get("access_date")),
    p_dry: f.get("dry_weight") ? Number(String(f.get("dry_weight")).replace(",", ".")) : null,
    p_days: f.getAll("days").map(Number), p_shift: String(f.get("shift") ?? "matin"), p_isolation: f.get("isolation") === "on",
  });
  if (error) redirect(`${D}?vue=patients&erreur=${enc(error.message)}`);
  revalidatePath(D); redirect(`${D}?vue=patients&ok=inscrit`);
}
export async function planWeek(monday: string) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("plan_dialysis_week", { p_monday: monday });
  if (error) redirect(`${D}?erreur=${enc(error.message)}`);
  revalidatePath(D); redirect(`${D}?jour=${monday}&ok=${enc(`${data} séance(s) planifiée(s)`)}`);
}
export async function sessionAction(id: string, day: string, action: string, f: FormData) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const p: Record<string, string> = {};
  for (const k of ["machine", "pre_weight", "pre_bp", "uf_goal_ml", "heparin_iu", "post_weight", "post_bp", "uf_ml", "duration_min", "ktv", "incidents"]) {
    const v = str(f.get(k)); if (v) p[k] = ["pre_weight", "post_weight", "ktv"].includes(k) ? v.replace(",", ".") : v;
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("dialysis_session_action", { p_id: id, p_action: action, p });
  if (error) redirect(`${D}?jour=${day}&erreur=${enc(error.message)}`);
  revalidatePath(D); redirect(`${D}?jour=${day}&ok=${enc("Séance mise à jour.")}#${id}`);
}
