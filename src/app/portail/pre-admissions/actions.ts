"use server";

import { redirect } from "next/navigation";
import { portalSession } from "@/lib/portal";
import { createServiceClient } from "@/lib/supabase/server";

export async function submitPreparation(id: string, form: FormData) {
  const session = await portalSession();
  if (!session) redirect("/portail?erreur=session");
  const { error } = await createServiceClient().rpc("submit_preadmission_portal", {
    p_id: id, p_patient: session.patient_id, p_clinic: session.clinic_id,
    p_identity: form.get("identity") === "on", p_coverage: form.get("coverage") === "on",
  });
  redirect(error ? "/portail/pre-admissions?erreur=1" : "/portail/pre-admissions?ok=1");
}
