"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

const back = (dept: string, vue: string, q: string): never => redirect(`/secretariat?service=${dept}&vue=${vue}&${q}`);

/** Arrivée ou absence d'un patient au rendez-vous ; à l'arrivée, la consultation est ouverte dans le service. */
export async function markAppointment(id: string, status: "arrive" | "absent", dept: string, date: string) {
  const staff = await requireRole(["admin", "secretariat", "accueil"]);
  const supabase = await createClient();
  const { data: a, error } = await supabase.from("appointments").update({ status }).eq("id", id).select("id, patient_id, doctor_id, reason").single();
  if (error) back(dept, "jour", `date=${date}&erreur=${encodeURIComponent(error.message)}`);
  if (status === "arrive") {
    await supabase.from("opd_visits").insert({ clinic_id: staff.clinic_id, patient_id: a!.patient_id, doctor_id: a!.doctor_id, appointment_id: a!.id, reason: a!.reason, department_id: dept });
  }
  revalidatePath("/secretariat");
  back(dept, "jour", `date=${date}&ok=${status}`);
}

export async function saveSecretariatReport(id: string, dept: string, ready: boolean, f: FormData) {
  await requireRole(["admin", "secretariat"]);
  const { error } = await (await createClient()).rpc("secretariat_save_report", { p_report: id, p_title: String(f.get("title") ?? ""), p_body: String(f.get("body") ?? ""), p_ready: ready });
  if (error) redirect(`/secretariat/compte-rendu/${id}?service=${dept}&erreur=${encodeURIComponent(error.message)}`);
  if (ready) back(dept, "comptes-rendus", "ok=pret");
  redirect(`/secretariat/compte-rendu/${id}?service=${dept}&ok=enregistre`);
}

export async function markReportSent(id: string, dept: string, f: FormData) {
  await requireRole(["admin", "secretariat", "medecin"]);
  const { error } = await (await createClient()).rpc("report_mark_sent", { p_report: id, p_channel: String(f.get("channel")), p_to: String(f.get("to") ?? "") });
  if (error) redirect(`/secretariat/compte-rendu/${id}?service=${dept}&erreur=${encodeURIComponent(error.message)}`);
  back(dept, "comptes-rendus", "ok=envoye");
}

/** Le médecin confie son brouillon (ou sa dictée) au secrétariat de son service. */
export async function sendToSecretariat(id: string, f: FormData) {
  await requireRole(["admin", "medecin", "imagerie"]);
  const { error } = await (await createClient()).rpc("report_to_secretariat", { p_report: id, p_department: String(f.get("department_id") ?? "") || null });
  redirect(`/comptes-rendus/${id}?${error ? `erreur=${encodeURIComponent(error.message)}` : "ok=secretariat"}`);
}
