"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str, toInt } from "@/lib/format";

const B = "/reeducation/seances";
const ROLES = ["admin", "medecin", "infirmier"] as const;
const back = (day: string, error: { message: string } | null, ok: string, extra = "") => { revalidatePath(B); redirect(`${B}?date=${day}&${error ? `erreur=${encodeURIComponent(error.message)}` : `ok=${ok}${extra}`}`); };

export async function prescribe(day: string, f: FormData) {
  const staff = await requireRole([...ROLES]);
  const { error } = await (await createClient()).from("rehab_prescriptions").insert({ clinic_id: staff.clinic_id, plan_id: str(f.get("plan_id")), kind: str(f.get("kind")), sessions: toInt(f.get("sessions")), note: str(f.get("note")) });
  back(day, error && { message: error.message.includes("check") ? "Nombre de séances invalide" : error.message }, "prescrit");
}
export async function scheduleSeries(day: string, presc: string, f: FormData) {
  await requireRole([...ROLES]);
  const { data, error } = await (await createClient()).rpc("rehab_schedule_series", { p_presc: presc, p_start: str(f.get("start")), p_time: str(f.get("time")),
    p_weekdays: f.getAll("wd").map(Number), p_therapist: str(f.get("therapist_id")), p_area: str(f.get("area")), p_duration: toInt(f.get("duration"), 30) });
  back(day, error, "planifie", `&n=${data ?? 0}`);
}
export async function markSession(day: string, id: string, status: "faite" | "absent") {
  const staff = await requireRole([...ROLES]);
  const { error } = await (await createClient()).from("rehab_sessions").update({ status, done_by: staff.id, done_at: new Date().toISOString() }).eq("id", id).eq("status", "prevue");
  back(day, error, status);
}
