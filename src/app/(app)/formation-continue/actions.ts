"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getStaff, requireRole } from "@/lib/session";
import { str } from "@/lib/format";
import type { Role } from "@/lib/types";

const P = "/formation-continue";
const enc = encodeURIComponent;
const MGR: Role[] = ["admin", "rh", "qualite"];
const go = (vue: string, error: { message: string } | null, ok: string): never => { revalidatePath(P); redirect(`${P}?vue=${vue}&${error ? "erreur=" + enc(error.message) : "ok=" + ok}`); };

export async function saveCourse(f: FormData) {
  await requireRole(MGR);
  const supabase = await createClient();
  const { error } = await supabase.rpc("save_course", {
    p_id: str(f.get("id")), p_title: String(f.get("title") ?? ""), p_theme: String(f.get("theme") ?? "autre"), p_hours: Number(String(f.get("hours") ?? "").replace(",", ".")) || 0,
    p_roles: f.getAll("roles").map(String), p_validity: f.get("validity") ? Number(f.get("validity")) : null, p_provider: str(f.get("provider")), p_active: true,
  });
  go("catalogue", error && error.message.includes("check") ? { message: "Titre (3 caractères au moins) et durée en heures obligatoires." } : error, "formation");
}
export async function seedCourses() {
  await requireRole(MGR);
  const supabase = await createClient();
  const { error } = await supabase.rpc("seed_courses");
  go("catalogue", error, "catalogue");
}
export async function planSession(f: FormData) {
  await requireRole(MGR);
  const date = String(f.get("date") ?? ""), time = String(f.get("time") || "09:00");
  const supabase = await createClient();
  const { error } = await supabase.rpc("plan_session", { p_course: String(f.get("course_id") ?? ""), p_starts: `${date}T${time}:00Z`, p_place: str(f.get("place")), p_trainer: str(f.get("trainer")), p_capacity: Number(f.get("capacity") || 15) });
  go("sessions", error, "session");
}
export async function enroll(session: string, profile: string | null, f?: FormData) {
  await getStaff();
  const who = profile ?? (f ? str(f.get("profile_id")) : null);
  const supabase = await createClient();
  const { error } = await supabase.rpc("enroll_session", { p_session: session, p_profile: who });
  go("sessions", error, "inscrit");
}
export async function cancelEnrollment(id: string) {
  await getStaff();
  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_enrollment", { p_enrollment: id });
  go("mes-formations", error, "annule");
}
export async function closeSession(session: string, f: FormData) {
  await requireRole(MGR);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("close_session", { p_session: session, p_present: f.getAll("present").map(String), p_failed: f.getAll("failed").map(String) });
  go("sessions", error, `cloture&n=${data ?? 0}`);
}
