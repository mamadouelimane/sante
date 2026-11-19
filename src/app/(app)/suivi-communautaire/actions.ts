"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";
import { CLOSE_ENROLLMENT, TRACE_METHOD, TRACE_OUTCOME, TRACE_SOURCE } from "@/lib/tracing";

const R = ["admin", "medecin", "infirmier", "accueil"] as const;
const back = (path: string, q: string): never => redirect(`${path}${path.includes("?") ? "&" : "?"}${q}`);

/** Relance faite (appel, SMS, visite) ou visite à domicile planifiée. */
export async function recordTracing(f: FormData) {
  const staff = await requireRole([...R]);
  const supabase = await createClient();
  const from = String(f.get("from") ?? "/suivi-communautaire");
  const source = String(f.get("source") ?? ""), method = String(f.get("method") ?? "");
  if (!TRACE_SOURCE[source] || !TRACE_METHOD[method]) back(from, "erreur=" + encodeURIComponent("Relance incomplète."));
  const plan = f.get("plan") === "1";
  const outcome = str(f.get("outcome"));
  if (!plan && (!outcome || !TRACE_OUTCOME[outcome])) back(from, "erreur=" + encodeURIComponent("Indiquez le résultat de la relance."));
  const patient_id = str(f.get("patient_id")), ref_id = str(f.get("ref_id"));
  const { error } = await supabase.from("tracing_actions").insert({
    patient_id, source, ref_id, method: plan ? "visite_domicile" : method, status: plan ? "planifiee" : "faite",
    planned_on: plan ? str(f.get("planned_on")) : null, outcome: plan ? null : outcome, next_attempt: str(f.get("next_attempt")),
    agent_name: str(f.get("agent_name")), notes: str(f.get("notes")),
  });
  if (error) back(from, "erreur=" + encodeURIComponent(error.message));
  // sortie définitive constatée : clôture de l'inscription au programme (soignants seulement)
  if (!plan && source === "programme" && ref_id && outcome && CLOSE_ENROLLMENT[outcome] && f.get("close") === "1" && ["admin", "medecin", "infirmier"].includes(staff.role)) {
    const { error: e2 } = await supabase.from("program_enrollments").update({ status: CLOSE_ENROLLMENT[outcome], outcome_at: new Date().toISOString().slice(0, 10), outcome_note: `Relance : ${TRACE_OUTCOME[outcome].label}` }).eq("id", ref_id).eq("status", "actif");
    if (e2) back(from, "erreur=" + encodeURIComponent(e2.message));
  }
  revalidatePath("/suivi-communautaire");
  back(from, `ok=${plan ? "planifiee" : "relance"}`);
}

/** Compte rendu d'une visite à domicile planifiée. */
export async function completeVisit(id: string, f: FormData) {
  await requireRole([...R]);
  const supabase = await createClient();
  const outcome = str(f.get("outcome"));
  if (!outcome || !TRACE_OUTCOME[outcome]) back("/suivi-communautaire/visites", "erreur=" + encodeURIComponent("Indiquez le résultat de la visite."));
  const { error } = await supabase.from("tracing_actions").update({ status: "faite", outcome, done_at: new Date().toISOString(), agent_name: str(f.get("agent_name")), notes: str(f.get("notes")) }).eq("id", id).eq("status", "planifiee");
  if (error) back("/suivi-communautaire/visites", "erreur=" + encodeURIComponent(error.message));
  back("/suivi-communautaire/visites", "ok=visite");
}
