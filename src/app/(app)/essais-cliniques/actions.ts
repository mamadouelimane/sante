"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str, toInt } from "@/lib/format";

const list = (v: FormDataEntryValue | null) => String(v ?? "").split(/[,;\s]+/).map((x) => x.trim().toUpperCase()).filter(Boolean);

export async function createTrial(f: FormData) {
  await requireRole(["admin", "medecin"]);
  const supabase = await createClient();
  const criteria: Record<string, unknown> = {};
  if (str(f.get("age_min"))) criteria.age_min = toInt(f.get("age_min"), 0);
  if (str(f.get("age_max"))) criteria.age_max = toInt(f.get("age_max"), 120);
  if (["F", "M"].includes(String(f.get("sex")))) criteria.sex = String(f.get("sex"));
  criteria.icd_include = list(f.get("icd_include")); criteria.icd_exclude = list(f.get("icd_exclude"));
  if (f.get("exclude_pregnant") === "1") criteria.exclude_pregnant = true;
  const { data, error } = await supabase.rpc("save_trial", { p_acronym: str(f.get("acronym")) ?? "", p_title: str(f.get("title")) ?? "", p_sponsor: str(f.get("sponsor")), p_registry: str(f.get("registry")),
    p_ethics: str(f.get("ethics")) ?? "", p_target: toInt(f.get("target"), 0) || null, p_criteria: criteria, p_arms: String(f.get("arms") ?? "").split(",").map((x) => x.trim()).filter(Boolean) });
  if (error) redirect(`/essais-cliniques?erreur=${encodeURIComponent(error.message.includes("duplicate") ? "Cet acronyme existe déjà." : error.message)}`);
  redirect(`/essais-cliniques/${data}?ok=cree`);
}

export async function setEnrollment(trialId: string, patientId: string, status: string, f: FormData) {
  await requireRole(["admin", "medecin"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_trial_enrollment", { p_trial: trialId, p_patient: patientId, p_status: status, p_consent: str(f.get("consent")), p_arm: str(f.get("arm")), p_reason: str(f.get("reason")) });
  revalidatePath(`/essais-cliniques/${trialId}`);
  redirect(`/essais-cliniques/${trialId}?${error ? `erreur=${encodeURIComponent(error.message)}` : `ok=${status}`}`);
}
