"use server";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";

/** Trace l'impression (ou la réimpression) du bracelet dans le journal d'audit. */
export async function logWristband(patientId: string, reprint: boolean) {
  await requireRole(["admin", "medecin", "infirmier", "accueil"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("log_wristband", { p_patient: patientId, p_reprint: reprint });
  return error ? error.message : null;
}
