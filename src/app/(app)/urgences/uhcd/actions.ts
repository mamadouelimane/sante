"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";
import { CLINICAL } from "@/lib/types";

export async function saveObservationPlan(id: string, version: string | null, form: FormData) {
  await requireRole(CLINICAL);
  const { error } = await (await createClient()).rpc("set_uhcd_observation_plan", {
    p_observation: id, p_version: version, p_objective: str(form.get("objective")),
    p_exams: str(form.get("exams")), p_minutes: Number(form.get("minutes")),
  });
  redirect(`/urgences/uhcd?${error ? `erreur=${encodeURIComponent(error.message)}` : "ok=plan"}#observation-${id}`);
}

export async function recordObservationReview(id: string, version: string, form: FormData) {
  await requireRole(CLINICAL);
  const { error } = await (await createClient()).rpc("record_uhcd_review", {
    p_observation: id, p_version: version, p_summary: str(form.get("review_summary")),
  });
  redirect(`/urgences/uhcd?${error ? `erreur=${encodeURIComponent(error.message)}` : "ok=reexamen"}#observation-${id}`);
}

export async function saveUhcd(f: FormData) {
  const staff = await requireRole(["admin", "medecin", "direction"]);
  const n = (k: string) => { const v = str(f.get(k)); return v ? Number(v) : null; };
  const { error } = await (await createClient()).from("er_settings").upsert({ clinic_id: staff.clinic_id, uhcd_max_hours: n("max_hours"), uhcd_alert_hours: n("alert_hours"), updated_at: new Date().toISOString() });
  revalidatePath("/urgences/uhcd");
  redirect(`/urgences/uhcd?${error ? `erreur=${encodeURIComponent("Durées invalides")}` : "ok=reglage"}`);
}
