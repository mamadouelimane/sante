"use server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";
import { OUTCOMES, PROGRAM } from "@/lib/programs";

const W = ["admin", "medecin", "infirmier"] as const;
const num = (v: FormDataEntryValue | null) => { const s = String(v ?? "").trim().replace(",", "."); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; };
const go = (pid: string, q: string): never => redirect(`/patients/${pid}/programmes?${q}`);

export async function enroll(patientId: string, f: FormData) {
  await requireRole([...W]);
  const program = String(f.get("program") ?? "");
  if (!PROGRAM[program]) go(patientId, "erreur=Programme inconnu.");
  const supabase = await createClient();
  const { error } = await supabase.from("program_enrollments").insert({ patient_id: patientId, program, category: str(f.get("category")), registration_number: str(f.get("registration_number")),
    enrolled_at: str(f.get("enrolled_at")) ?? undefined, details: { schema: str(f.get("regimen")) } });
  if (error) go(patientId, `erreur=${encodeURIComponent(error.message.includes("program_one_active") ? "Le patient est déjà suivi dans ce programme." : error.message.includes("check") ? "Date d'inscription invalide." : error.message)}`);
  go(patientId, "ok=inscrit");
}

export async function addProgramVisit(patientId: string, enrollmentId: string, f: FormData) {
  await requireRole([...W]);
  const supabase = await createClient();
  const sputum = str(f.get("sputum")), adherence = str(f.get("adherence"));
  const { error } = await supabase.from("program_visits").insert({
    enrollment_id: enrollmentId, visit_date: str(f.get("visit_date")) ?? undefined, weight: num(f.get("weight")), sys: num(f.get("sys")), dia: num(f.get("dia")),
    glucose: num(f.get("glucose")), hba1c: num(f.get("hba1c")), viral_load: num(f.get("viral_load")), cd4: num(f.get("cd4")),
    sputum: sputum && ["positif", "negatif", "non_fait"].includes(sputum) ? sputum : null, adherence: adherence && ["bonne", "moyenne", "mauvaise"].includes(adherence) ? adherence : null,
    treatment: str(f.get("treatment")), next_visit: str(f.get("next_visit")), notes: str(f.get("notes")),
  });
  if (error) go(patientId, `erreur=${encodeURIComponent(error.message)}`);
  go(patientId, "ok=visite");
}

export async function closeEnrollment(patientId: string, enrollmentId: string, program: string, f: FormData) {
  await requireRole([...W]);
  const status = String(f.get("status") ?? "");
  if (!OUTCOMES[program]?.includes(status)) go(patientId, "erreur=Issue invalide pour ce programme.");
  const supabase = await createClient();
  const { error } = await supabase.from("program_enrollments").update({ status, outcome_at: str(f.get("outcome_at")) ?? new Date().toISOString().slice(0, 10), outcome_note: str(f.get("outcome_note")) }).eq("id", enrollmentId);
  if (error) go(patientId, `erreur=${encodeURIComponent(error.message)}`);
  go(patientId, "ok=issue");
}
