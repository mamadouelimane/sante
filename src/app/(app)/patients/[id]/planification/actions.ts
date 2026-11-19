"use server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";

export async function addFpVisit(patientId: string, f: FormData) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const supabase = await createClient();
  const kind = String(f.get("kind") ?? "");
  const method = str(f.get("method"));
  const back = (m: string): never => redirect(`/patients/${patientId}/planification?erreur=${encodeURIComponent(m)}`);
  if (!["conseil", "arret"].includes(kind) && !method) back("Choisissez la méthode.");
  if (kind === "arret" && !str(f.get("stop_reason"))) back("Indiquez le motif d'arrêt.");
  const { data, error } = await supabase.from("fp_visits").insert({
    patient_id: patientId, kind, method: kind === "conseil" ? null : method, quantity: Math.max(0, parseInt(String(f.get("quantity") ?? "1"), 10) || 0),
    postpartum: f.get("postpartum") === "1", side_effects: str(f.get("side_effects")), stop_reason: str(f.get("stop_reason")), next_visit: str(f.get("next_visit")),
  }).select("next_visit").single();
  if (error) back(error.message);
  redirect(`/patients/${patientId}/planification?ok=1${data?.next_visit ? `&rdv=${data.next_visit}` : ""}`);
}
