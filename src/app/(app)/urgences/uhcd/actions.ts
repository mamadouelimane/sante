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

export async function manageExpectedExam(observation: string, exam: string | null, form: FormData) {
  await requireRole(CLINICAL);
  const { error } = await (await createClient()).rpc("manage_uhcd_expected_exam", {
    p_observation: observation, p_exam: exam, p_value: str(form.get(exam ? "exam_status" : "exam_label")), p_note: str(form.get("exam_note")),
    p_due_minutes: !exam && str(form.get("exam_due_minutes")) ? Number(form.get("exam_due_minutes")) : null,
  });
  redirect(`/urgences/uhcd?${error ? `erreur=${encodeURIComponent(error.message)}` : exam ? "ok=examen" : "ok=ajout-examen"}#observation-${observation}`);
}

export async function acknowledgeExamAlert(observation: string, exam: string, alert: string) {
  await requireRole(CLINICAL);
  const { error } = await (await createClient()).rpc("ack_uhcd_exam_alert", { p_alert: alert });
  const query = new URLSearchParams({ examen: exam, ...(error ? { erreur: error.message } : { ok: "alerte-examen" }) });
  redirect(`/urgences/uhcd?${query}#observation-${observation}`);
}

export async function manageExamEscalation(observation: string, exam: string, alert: string, step: "prise_en_charge" | "cloture", form: FormData) {
  await requireRole(CLINICAL);
  const { error } = await (await createClient()).rpc("manage_uhcd_exam_escalation", {
    p_alert: alert, p_step: step, p_reason: str(form.get("closure_reason")),
  });
  const query = new URLSearchParams({ examen: exam, ...(error ? { erreur: error.message } : { ok: step }) });
  redirect(`/urgences/uhcd?${query}#observation-${observation}`);
}

export async function linkDiagnosticExam(observation: string, exam: string, form: FormData) {
  await requireRole(CLINICAL);
  const [channel, order] = String(form.get("diagnostic_order") ?? "").split(":");
  const { error } = await (await createClient()).rpc("link_uhcd_diagnostic_exam", {
    p_observation: observation, p_exam: exam, p_channel: channel, p_order: order || null,
  });
  redirect(`/urgences/uhcd?${error ? `erreur=${encodeURIComponent(error.message)}` : "ok=liaison"}#observation-${observation}`);
}

export async function saveUhcd(f: FormData) {
  const staff = await requireRole(["admin", "medecin", "direction"]);
  const n = (k: string) => { const v = str(f.get(k)); return v ? Number(v) : null; };
  const { error } = await (await createClient()).from("er_settings").upsert({ clinic_id: staff.clinic_id, uhcd_max_hours: n("max_hours"), uhcd_alert_hours: n("alert_hours"), updated_at: new Date().toISOString() });
  revalidatePath("/urgences/uhcd");
  redirect(`/urgences/uhcd?${error ? `erreur=${encodeURIComponent("Durées invalides")}` : "ok=reglage"}`);
}
