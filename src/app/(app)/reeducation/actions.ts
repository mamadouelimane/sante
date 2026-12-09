"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";
import { BARTHEL } from "@/lib/specialties";

export async function recordDeviceStep(plan: string, device: string | null, form: FormData) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const { error } = await (await createClient()).rpc("track_rehab_device", {
    p_plan: plan, p_device: device, p_step: device ? str(form.get("step")) : "prescrit",
    p_label: str(form.get("label")), p_reference: str(form.get("reference")), p_note: str(form.get("note")),
  });
  redirect(`/reeducation/${plan}?${error ? `erreur=${encodeURIComponent(error.message)}` : "ok=appareillage"}#appareillage`);
}

export async function addPlan(f: FormData) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const supabase = await createClient();
  const { data: p } = await supabase.from("patients").select("id").eq("file_number", (str(f.get("file")) ?? "").toUpperCase()).maybeSingle();
  if (!p) redirect(`/reeducation?erreur=${encodeURIComponent("Numéro de dossier introuvable.")}`);
  const { data, error } = await supabase.rpc("add_rehab_plan", { p_patient: p!.id, p_condition: str(f.get("condition")) ?? "", p_impairment: String(f.get("impairment") ?? "autre"), p_goals: str(f.get("goals")) ?? "", p_devices: f.getAll("device").map(String), p_card: f.get("card") === "1" });
  if (error) redirect(`/reeducation?erreur=${encodeURIComponent(error.message)}`);
  redirect(`/reeducation/${data}?ok=cree`);
}

export async function addBarthel(planId: string, f: FormData) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const supabase = await createClient();
  const items = Object.fromEntries(BARTHEL.map(([k]) => [k, Number(f.get(k))]));
  const { data, error } = await supabase.rpc("record_barthel", { p_plan: planId, p_items: items, p_note: str(f.get("note")) });
  revalidatePath(`/reeducation/${planId}`);
  redirect(`/reeducation/${planId}?${error ? `erreur=${encodeURIComponent(error.message)}` : `ok=barthel&score=${data}`}`);
}

// ---------------------------------------------------------------- lot 114 : objectifs SMART et échelles
const back = (id: string, q: string): never => { revalidatePath(`/reeducation/${id}`); redirect(`/reeducation/${id}?${q}`); };
export async function addGoal(planId: string, f: FormData) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const { error } = await (await createClient()).rpc("rehab_goal_add", { p_plan: planId, p_domain: String(f.get("domain") ?? "activite"), p_goal: str(f.get("goal")) ?? "",
    p_measure: str(f.get("measure")) ?? "", p_baseline: str(f.get("baseline")), p_target: str(f.get("target")) ?? "", p_due: str(f.get("due")) });
  if (error) back(planId, `erreur=${encodeURIComponent(error.message)}`);
  back(planId, "ok=objectif");
}
export async function reviewGoal(planId: string, goalId: string, f: FormData) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const { error } = await (await createClient()).rpc("rehab_goal_review", { p_goal: goalId, p_status: String(f.get("status") ?? ""), p_result: str(f.get("result")) ?? "" });
  if (error) back(planId, `erreur=${encodeURIComponent(error.message)}`);
  back(planId, "ok=bilan");
}
export async function addMeasure(planId: string, f: FormData) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const v = Number(String(f.get("value") ?? "").replace(",", "."));
  const { error } = await (await createClient()).rpc("rehab_measure", { p_plan: planId, p_scale: String(f.get("scale") ?? ""), p_value: Number.isFinite(v) && String(f.get("value") ?? "").trim() ? v : null });
  if (error) back(planId, `erreur=${encodeURIComponent(error.message)}`);
  back(planId, "ok=mesure");
}
