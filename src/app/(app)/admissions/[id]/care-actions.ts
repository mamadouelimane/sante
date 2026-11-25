"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";

const enc = encodeURIComponent;
const go = (id: string, page: string, q: string): never => redirect(`/admissions/${id}/${page}?${q}`);
const num = (v: FormDataEntryValue | null) => { const s = String(v ?? "").trim().replace(",", "."); return s ? Number(s) : null; };
const msg = (m: string) => (m.includes("check") ? "Valeur hors limites : vérifiez la saisie." : m);

export async function addIcuObs(id: string, f: FormData) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const supabase = await createClient();
  const p: Record<string, unknown> = {};
  for (const k of ["gcs_e", "gcs_v", "gcs_m", "rass", "sys", "dia", "hr", "spo2", "temp", "rr", "fio2", "peep", "glycemia", "intake_ml", "output_ml", "urine_ml"]) p[k] = num(f.get(k));
  p.vent_mode = str(f.get("vent_mode")); p.note = str(f.get("note"));
  const at = str(f.get("at"));
  const { error } = await supabase.rpc("add_icu_obs", { p_admission: id, p_at: at ? new Date(`${at}:00Z`).toISOString() : null, p });
  if (error) go(id, "reanimation", `erreur=${enc(msg(error.message))}`);
  revalidatePath(`/admissions/${id}/reanimation`);
  go(id, "reanimation", "ok=mesure");
}

export async function prescribeKine(id: string, patientId: string, f: FormData) {
  await requireRole(["admin", "medecin"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("prescribe_kine", { p_patient: patientId, p_admission: id, p_kind: str(f.get("kind")), p_indication: str(f.get("indication")) ?? "",
    p_sessions: Number(f.get("sessions")) || 0, p_frequency: str(f.get("frequency")) });
  if (error) go(id, "kine", `erreur=${enc(msg(error.message))}`);
  go(id, "kine", "ok=prescrit");
}

export async function kineSession(id: string, rx: string, f: FormData) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("record_kine_session", { p_prescription: rx, p_duration: Number(f.get("duration")) || 0, p_content: str(f.get("content")) ?? "",
    p_pain_before: num(f.get("pain_before")), p_pain_after: num(f.get("pain_after")), p_tolerance: str(f.get("tolerance")) });
  if (error) go(id, "kine", `erreur=${enc(msg(error.message))}`);
  revalidatePath(`/admissions/${id}/kine`);
  go(id, "kine", "ok=seance");
}

export async function stopKine(id: string, rx: string, f: FormData) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("close_kine", { p_prescription: rx, p_note: str(f.get("note")) });
  go(id, "kine", error ? `erreur=${enc(error.message)}` : "ok=arretee");
}

export async function assessNutrition(id: string, patientId: string, f: FormData) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("assess_nutrition", {
    p_patient: patientId, p_admission: id, p_weight: num(f.get("weight")), p_height: num(f.get("height")), p_muac: num(f.get("muac")), p_loss: num(f.get("loss")),
    p_intake: f.get("intake") === "1", p_severe: f.get("severe") === "1", p_plan: str(f.get("plan")), p_diet: str(f.get("diet")), p_supplements: str(f.get("supplements")), p_route: str(f.get("route")),
  });
  if (error) go(id, "nutrition", `erreur=${enc(msg(error.message))}`);
  revalidatePath(`/admissions/${id}/nutrition`);
  go(id, "nutrition", "ok=evaluation");
}

/** Lot 113 : fiche quotidienne de réanimation (SOFA, paquets de prévention, ABCDEF). */
export async function saveIcuDay(id: string, f: FormData) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const p: Record<string, unknown> = {};
  for (const k of ["pf_ratio", "platelets", "bilirubin", "cardio", "gcs", "creatinine", "urine_ml", "mobility"]) p[k] = num(f.get(k));
  for (const k of ["ventilated", "hob", "sat", "oral_care", "cuff", "pud", "dvt", "pain_assessed", "family"]) p[k] = f.get(k) === "on";
  for (const k of ["cvc_needed", "urinary_needed"]) { const v = str(f.get(k)); p[k] = v === "oui" ? true : v === "non" ? false : null; }
  p.sbt_result = str(f.get("sbt_result")); p.sbt_reason = str(f.get("sbt_reason")); p.cam_icu = str(f.get("cam_icu")); p.goals = str(f.get("goals"));
  const supabase = await createClient();
  const { error } = await supabase.rpc("icu_day_save", { p_admission: id, p_day: str(f.get("day")) ?? new Date().toISOString().slice(0, 10), p });
  if (error) go(id, "reanimation", `erreur=${enc(msg(error.message))}`);
  revalidatePath(`/admissions/${id}/reanimation`);
  go(id, "reanimation", "ok=fiche");
}
