"use server";
import { redirect } from "next/navigation";
import { createServiceClient } from "@/lib/supabase/server";
import { portalSession } from "@/lib/portal";
import { aiCall, parseJson, pseudonymize } from "@/lib/ai-gateway";
import { PREP_FIELDS, PREP_SYSTEM, topicsFromRules, type PrepAnswers } from "@/lib/visit-prep";

export async function savePrep(appointmentId: string, f: FormData) {
  const s = await portalSession();
  if (!s) redirect("/portail?erreur=session");
  const db = createServiceClient();
  const { data: a } = await db.from("appointments").select("id, patient_id, clinic_id, status, start_at").eq("id", appointmentId).maybeSingle();
  if (!a || a.patient_id !== s.patient_id || a.status !== "prevu") redirect("/portail/espace?vue=rendez-vous");
  const answers: PrepAnswers = {};
  for (const [k] of PREP_FIELDS) { const v = String(f.get(k) ?? "").trim().slice(0, 1500); if (v) answers[k] = v; }
  if (!answers.motif) redirect(`/portail/preparer/${appointmentId}?erreur=motif`);
  let topics = topicsFromRules(answers), source: "ia" | "regles" = "regles";
  const { data: ai } = await db.from("ai_settings").select("provider, allow_prep").eq("clinic_id", a.clinic_id).maybeSingle();
  if (ai && ai.provider !== "desactive" && ai.allow_prep) {
    const { data: p } = await db.from("patients").select("first_name, last_name").eq("id", s.patient_id).single();
    const r = await aiCall(db, "preparation", { clinicId: a.clinic_id, system: PREP_SYSTEM, json: true, prompt: pseudonymize(JSON.stringify(answers), p ? [p.first_name, p.last_name] : []) });
    const j = r.ok ? parseJson<{ points?: string[] }>(r.text) : null;
    if (j?.points?.length) { topics = j.points.slice(0, 8).map((x) => String(x).slice(0, 300)); source = "ia"; }
  }
  await db.from("visit_preparations").upsert({ clinic_id: a.clinic_id, patient_id: s.patient_id, appointment_id: a.id, answers, topics, topics_source: source, updated_at: new Date().toISOString(), seen_at: null, seen_by: null }, { onConflict: "appointment_id" });
  redirect("/portail/espace?vue=rendez-vous&ok=prepare");
}
