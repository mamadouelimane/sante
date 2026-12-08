"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getStaff, requireRole } from "@/lib/session";
import { str, toInt } from "@/lib/format";

const msg = (s: string) => encodeURIComponent(s);
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const d = (f: FormData, k: string) => (ISO.test(String(f.get(k) ?? "")) ? String(f.get(k)) : null);
const fail = (path: string, e: { message: string }, hint = "Champs obligatoires manquants.") => redirect(`${path}?erreur=${msg(e.message.includes("check") || e.message.includes("null value") ? hint : e.message)}`);

export async function addOpening(f: FormData) {
  const staff = await requireRole(["admin", "rh"]);
  const supabase = await createClient();
  const year = str(f.get("forecast_year"));
  const cost = str(f.get("forecast_cost"));
  if ((year || cost) && (!year || !cost || !/^[0-9]{4}$/.test(year) || Number(year) < 2020 || Number(year) > 2100 ||
    !/^[0-9]+$/.test(cost) || Number(cost) <= 0 || Number(cost) > 1000000000000)) {
    redirect(`/rh/recrutement?erreur=${encodeURIComponent("Saisissez ensemble l’exercice et un coût prévisionnel valide en FCFA.")}`);
  }
  const { error } = await supabase.from("job_openings").insert({ clinic_id: staff.clinic_id, title: str(f.get("title")) ?? "", department_id: str(f.get("department_id")), contract_type: String(f.get("contract_type") ?? "cdi"), positions: toInt(f.get("positions"), 1), description: str(f.get("description")), closes_on: d(f, "closes_on"), forecast_year: year ? Number(year) : null, forecast_cost_per_position: cost ? Number(cost) : null });
  if (error) fail("/rh/recrutement", error, "Intitulé du poste obligatoire.");
  revalidatePath("/rh/recrutement"); redirect("/rh/recrutement?ok=poste");
}
export async function addCandidate(openingId: string, f: FormData) {
  const staff = await requireRole(["admin", "rh"]);
  const supabase = await createClient();
  const { error } = await supabase.from("job_candidates").insert({ clinic_id: staff.clinic_id, opening_id: openingId, full_name: str(f.get("full_name")) ?? "", phone: str(f.get("phone")), email: str(f.get("email")), source: str(f.get("source")) });
  if (error) fail("/rh/recrutement", error, "Nom du candidat obligatoire.");
  revalidatePath("/rh/recrutement"); redirect(`/rh/recrutement?ok=candidat#p-${openingId}`);
}
export async function moveCandidate(id: string, f: FormData) {
  await requireRole(["admin", "rh"]);
  const supabase = await createClient();
  const when = String(f.get("interview_at") ?? "");
  const score = String(f.get("score") ?? "").replace(",", ".");
  const { error } = await supabase.from("job_candidates").update({ stage: String(f.get("stage")), interview_at: when ? new Date(when).toISOString() : null, score: score ? Number(score) : null, notes: str(f.get("notes")) }).eq("id", id);
  if (error) fail("/rh/recrutement", error, "Note sur 20.");
  revalidatePath("/rh/recrutement"); redirect("/rh/recrutement?ok=candidat");
}
export async function closeOpening(id: string, status: "pourvu" | "annule") {
  await requireRole(["admin", "rh"]);
  const supabase = await createClient();
  await supabase.from("job_openings").update({ status }).eq("id", id);
  revalidatePath("/rh/recrutement"); redirect("/rh/recrutement?ok=poste");
}
export async function startAppraisal(employeeId: string, year: number) {
  const staff = await requireRole(["admin", "rh"]);
  const supabase = await createClient();
  const { data, error } = await supabase.from("appraisals").insert({ clinic_id: staff.clinic_id, employee_id: employeeId, year, evaluator_id: staff.id }).select("id").single();
  if (error) fail("/rh/evaluations", error);
  redirect(`/rh/evaluations/${data!.id}`);
}
export async function saveAppraisal(id: string, f: FormData) {
  await requireRole(["admin", "rh"]);
  const supabase = await createClient();
  const sign = f.get("sign") === "on";
  if (sign && !f.get("rating")) redirect(`/rh/evaluations/${id}?erreur=${msg("Choisissez l'appréciation avant de signer.")}`);
  const { error } = await supabase.from("appraisals").update({ objectives_review: str(f.get("objectives_review")), next_objectives: str(f.get("next_objectives")), rating: str(f.get("rating")), training_needs: str(f.get("training_needs")), ...(sign ? { evaluator_signed_at: new Date().toISOString() } : {}), updated_at: new Date().toISOString() }).eq("id", id).is("employee_signed_at", null);
  if (error) fail(`/rh/evaluations/${id}`, error);
  revalidatePath(`/rh/evaluations/${id}`); redirect(`/rh/evaluations/${id}?ok=1`);
}
export async function signMyAppraisal(id: string, f: FormData) {
  await getStaff();
  const supabase = await createClient();
  const { error } = await supabase.rpc("sign_my_appraisal", { p_id: id, p_comment: str(f.get("employee_comment")) ?? "" });
  if (error) redirect(`/rh/evaluations/${id}?erreur=${msg(error.message)}`);
  redirect(`/rh/evaluations/${id}?ok=signe`);
}
export async function addTrainee(f: FormData) {
  const staff = await requireRole(["admin", "rh"]);
  const supabase = await createClient();
  const { error } = await supabase.from("trainees").insert({ clinic_id: staff.clinic_id, full_name: str(f.get("full_name")) ?? "", kind: String(f.get("kind") ?? "stagiaire"), school: str(f.get("school")), level: str(f.get("level")), department_id: str(f.get("department_id")), supervisor_id: str(f.get("supervisor_id")), starts_on: d(f, "starts_on"), ends_on: d(f, "ends_on"), phone: str(f.get("phone")) });
  if (error) fail("/rh/stagiaires", error, "Nom, dates de début et de fin obligatoires (la fin après le début).");
  revalidatePath("/rh/stagiaires"); redirect("/rh/stagiaires?ok=1");
}
export async function addDuty(traineeId: string, f: FormData) {
  const staff = await requireRole(["admin", "rh"]);
  const supabase = await createClient();
  const { error } = await supabase.from("trainee_duties").insert({ clinic_id: staff.clinic_id, trainee_id: traineeId, duty_date: d(f, "duty_date"), kind: String(f.get("kind") ?? "garde"), department_id: str(f.get("department_id")) });
  if (error) redirect(`/rh/stagiaires/${traineeId}?erreur=${msg(error.code === "23505" ? "Déjà de garde ce jour-là." : error.message)}`);
  revalidatePath(`/rh/stagiaires/${traineeId}`); redirect(`/rh/stagiaires/${traineeId}?ok=garde`);
}
export async function evaluateTrainee(id: string, f: FormData) {
  await requireRole(["admin", "rh", "medecin", "infirmier"]);
  const supabase = await createClient();
  const { data, error } = await supabase.from("trainees").update({ final_rating: str(f.get("final_rating")), final_comment: str(f.get("final_comment")), evaluated_at: new Date().toISOString() }).eq("id", id).select("id");
  if (error || !data?.length) redirect(`/rh/stagiaires/${id}?erreur=${msg(error?.message ?? "Seuls l'encadrant et les RH évaluent le stage.")}`);
  revalidatePath(`/rh/stagiaires/${id}`); redirect(`/rh/stagiaires/${id}?ok=evalue`);
}
