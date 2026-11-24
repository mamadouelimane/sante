"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";

const err = (m: string): never => redirect(`/sante-mentale?erreur=${encodeURIComponent(m)}`);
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
