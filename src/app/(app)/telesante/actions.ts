"use server";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";

const msg = (e: { message: string }) => encodeURIComponent(e.message);

export async function scheduleTeleconsultation(patientId: string, f: FormData) {
  await requireRole(["admin", "medecin", "accueil"]);
  const day = String(f.get("day") ?? ""), time = String(f.get("time") ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^\d{2}:\d{2}$/.test(time)) redirect(`/telesante/nouvelle?patient=${patientId}&erreur=${encodeURIComponent("Date et heure obligatoires.")}`);
  const at = new Date(`${day}T${time}:00+00:00`).toISOString();   // heure de Dakar = UTC
  const h = await headers();
  const base = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("schedule_teleconsultation", {
    p_patient: patientId, p_doctor: String(f.get("doctor_id") ?? ""), p_at: at, p_duration: Number(f.get("duration") ?? 20),
    p_reason: String(f.get("reason") ?? ""), p_base: base, p_sms: f.get("sms") === "on",
  });
  if (error) redirect(`/telesante/nouvelle?patient=${patientId}&erreur=${msg(error)}`);
  revalidatePath("/telesante");
  redirect(`/telesante/${data}?ok=planifiee`);
}

export async function teleconsultationAction(id: string, action: "demarrer" | "terminer" | "annuler" | "absent", f: FormData) {
  await requireRole(["admin", "medecin", "accueil"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("teleconsultation_action", { p_id: id, p_action: action, p_consent: f.get("consent") === "on", p_notes: str(f.get("notes")) });
  if (error) redirect(`/telesante/${id}?erreur=${msg(error)}`);
  revalidatePath(`/telesante/${id}`);
  redirect(`/telesante/${id}?ok=${action}`);
}

export async function requestExpertise(patientId: string, f: FormData) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("request_expertise", {
    p_patient: patientId, p_facility: String(f.get("facility_id") ?? ""), p_specialty: String(f.get("specialty") ?? ""),
    p_urgency: f.get("urgency") === "urgente" ? "urgente" : "normale", p_question: String(f.get("question") ?? ""),
    p_summary: str(f.get("summary")), p_share_identity: f.get("share_identity") === "on",
  });
  if (error) redirect(`/telesante/expertise/nouvelle?patient=${patientId}&erreur=${msg(error)}`);
  revalidatePath("/telesante");
  redirect(`/telesante/expertise/${data}?ok=envoyee`);
}

export async function answerExpertise(id: string, action: "prendre" | "repondre" | "refuser", f: FormData) {
  await requireRole(["admin", "medecin"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("answer_expertise", { p_id: id, p_action: action, p_answer: str(f.get("answer")), p_recommendation: str(f.get("recommendation")) });
  if (error) redirect(`/telesante/expertise/${id}?erreur=${msg(error)}`);
  revalidatePath(`/telesante/expertise/${id}`);
  redirect(`/telesante/expertise/${id}?ok=${action}`);
}

export async function cancelExpertise(id: string) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_expertise", { p_id: id });
  if (error) redirect(`/telesante/expertise/${id}?erreur=${msg(error)}`);
  redirect(`/telesante/expertise/${id}?ok=annulee`);
}
