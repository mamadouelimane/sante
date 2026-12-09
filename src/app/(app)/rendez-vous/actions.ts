"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str, toInt } from "@/lib/format";
import { FRONT } from "@/lib/types";

export async function createAppointment(f: FormData) {
  const staff = await requireRole(FRONT);
  const supabase = await createClient();
  const patient = str(f.get("patient_id"));
  const doctor = str(f.get("doctor_id"));
  const date = str(f.get("date"));
  const time = str(f.get("time"));
  const minutes = Math.min(240, Math.max(5, toInt(f.get("duration"), 20)));
  if (!patient || !doctor || !date || !time) redirect(`/rendez-vous?nouveau=1&patient=${patient ?? ""}&erreur=champs`);
  // Dakar = UTC+0 toute l'année
  const start = new Date(`${date}T${time}:00Z`);
  const end = new Date(start.getTime() + minutes * 60000);
  const { error } = await supabase.from("appointments").insert({
    clinic_id: staff.clinic_id, patient_id: patient, doctor_id: doctor,
    start_at: start.toISOString(), end_at: end.toISOString(), reason: str(f.get("reason")),
  });
  if (error) {
    const msg = error.message.includes("appointments_no_overlap") ? "chevauchement" : encodeURIComponent(error.message);
    redirect(`/rendez-vous?nouveau=1&patient=${patient}&date=${date}&erreur=${msg}`);
  }
  revalidatePath("/rendez-vous");
  redirect(`/rendez-vous?date=${date}&ok=cree`);
}

export async function setAppointmentStatus(id: string, status: "arrive" | "annule" | "absent", date: string) {
  const staff = await requireRole(FRONT);
  const supabase = await createClient();
  const { data: a, error } = await supabase.from("appointments").update({ status }).eq("id", id)
    .select("id, patient_id, doctor_id, reason").single();
  if (error) redirect(`/rendez-vous?date=${date}&erreur=${encodeURIComponent(error.message)}`);
  if (status === "arrive") {
    await supabase.from("opd_visits").insert({
      clinic_id: staff.clinic_id, patient_id: a.patient_id, doctor_id: a.doctor_id, appointment_id: a.id, reason: a.reason,
    });
  }
  revalidatePath("/rendez-vous");
  redirect(`/rendez-vous?date=${date}&ok=${status}`);
}

export async function reallocateAppointment(original: string, date: string, form: FormData) {
  await requireRole(FRONT);
  const db = await createClient();
  const { error } = await db.rpc("reallocate_appointment", {
    p_original: original, p_patient: str(form.get("patient_id")),
    p_contact: str(form.get("contact")), p_reason: str(form.get("reason")),
  });
  redirect(`/rendez-vous?${new URLSearchParams({ date, ...(error ? { erreur: error.message } : { ok: "reattribue" }) })}`);
}
