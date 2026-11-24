"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";

const go = (back: string, q: string): never => redirect(`${back}${back.includes("?") ? "&" : "?"}${q}`);

export async function seedPathways() {
  const staff = await requireRole(["admin", "medecin"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("seed_pathways", { p_clinic: staff.clinic_id });
  go("/parcours", error ? `erreur=${encodeURIComponent(error.message)}` : "ok=charges");
}

export async function enrollPathway(admissionId: string, f: FormData) {
  await requireRole(["admin", "medecin"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("enroll_pathway", { p_admission: admissionId, p_pathway: str(f.get("pathway_id")) });
  revalidatePath(`/admissions/${admissionId}/parcours`);
  go(`/admissions/${admissionId}/parcours`, error ? `erreur=${encodeURIComponent(error.message.includes("duplicate") ? "Ce parcours est déjà ouvert pour ce séjour." : error.message)}` : "ok=inclus");
}

export async function stepDone(admissionId: string, enrollmentId: string, step: number, outcome: "fait" | "ecart", f: FormData) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("complete_pathway_step", { p_enrollment: enrollmentId, p_step: step, p_outcome: outcome, p_note: str(f.get("note")) });
  revalidatePath(`/admissions/${admissionId}/parcours`);
  go(`/admissions/${admissionId}/parcours`, error ? `erreur=${encodeURIComponent(error.message)}` : "ok=etape");
}

export async function stopPathway(admissionId: string, enrollmentId: string, f: FormData) {
  await requireRole(["admin", "medecin"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("stop_pathway", { p_enrollment: enrollmentId, p_reason: str(f.get("reason")) });
  go(`/admissions/${admissionId}/parcours`, error ? `erreur=${encodeURIComponent(error.message)}` : "ok=arrete");
}
