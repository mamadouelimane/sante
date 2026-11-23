"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";

type Ctx = { patientId: string; visitId: string | null; admissionId: string | null; back: string };
type Sugg = { code: string; label: string; evidence: string; score: number };
const go = (back: string, q: string) => redirect(`${back}${back.includes("?") ? "&" : "?"}${q}`);
const CLIN = ["admin", "medecin", "infirmier"] as const;

async function log(ctx: Ctx, kind: "codage" | "resume", suggestion: string, evidence: string | null, score: number | null, decision: string, comment: string | null) {
  const supabase = await createClient();
  return supabase.rpc("log_suggestion", { p_kind: kind, p_patient: ctx.patientId, p_visit: ctx.visitId, p_admission: ctx.admissionId, p_suggestion: suggestion, p_evidence: evidence, p_score: score, p_decision: decision, p_comment: comment });
}

/** Le soignant retient le code proposé : il est ajouté aux diagnostics (principal s'il n'y en a pas encore). */
export async function acceptCode(ctx: Ctx, s: Sugg) {
  const staff = await requireRole([...CLIN]);
  const supabase = await createClient();
  const { data: icd } = await supabase.from("icd10").select("code, label, notifiable").eq("code", s.code).maybeSingle();
  if (!icd) go(ctx.back, `erreur=${encodeURIComponent("Code inconnu du référentiel.")}`);
  let q = supabase.from("diagnoses").select("id", { count: "exact", head: true }).eq("rank", "principal").neq("status", "errone");
  q = ctx.visitId ? q.eq("visit_id", ctx.visitId) : q.eq("admission_id", ctx.admissionId!);
  const { count } = await q;
  const { error } = await supabase.from("diagnoses").insert({
    clinic_id: staff.clinic_id, patient_id: ctx.patientId, visit_id: ctx.visitId, admission_id: ctx.admissionId,
    code: icd!.code, label: icd!.label, rank: count ? "associe" : "principal", certainty: "confirme", chronic: false, recorded_by: staff.id,
  });
  if (error) go(ctx.back, `erreur=${encodeURIComponent(error.message)}`);
  await log(ctx, "codage", `${s.code} ${s.label}`, s.evidence, s.score, "acceptee", null);
  revalidatePath(ctx.back.split("?")[0]);
  go(ctx.back, `ok=${icd!.notifiable ? "mdo" : "diagnostic"}`);
}

export async function rejectCode(ctx: Ctx, s: Sugg) {
  await requireRole([...CLIN]);
  const { error } = await log(ctx, "codage", `${s.code} ${s.label}`, s.evidence, s.score, "refusee", null);
  if (error) go(ctx.back, `erreur=${encodeURIComponent(error.message)}`);
  revalidatePath(ctx.back.split("?")[0]);
  go(ctx.back, "ok=suggestion_ecartee");
}

/** Avis du soignant sur la synthèse : utile, ou inexacte avec la précision de ce qui ne va pas. */
export async function rateSummary(ctx: Ctx, f: FormData) {
  await requireRole([...CLIN]);
  const decision = str(f.get("avis")) === "inexacte" ? "inexacte" : "utile";
  const { error } = await log(ctx, "resume", "Synthèse du dossier", null, null, decision, str(f.get("comment")));
  if (error) go(ctx.back, `erreur=${encodeURIComponent(error.message.includes("Précisez") ? "Précisez ce qui est inexact dans la synthèse." : error.message)}`);
  go(ctx.back, "ok=avis_synthese");
}
