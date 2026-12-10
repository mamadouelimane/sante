"use server";

import { redirect } from "next/navigation";
import { str } from "@/lib/format";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { CLINICAL } from "@/lib/types";

function back(visit: string, error: { message: string } | null) {
  redirect(`/urgences/${visit}?${error ? `erreur=${encodeURIComponent(error.message)}` : "ok=suivi"}#suivi`);
}

export async function addDischargeFollowup(visit: string, form: FormData) {
  await requireRole(CLINICAL);
  const db = await createClient();
  const { error } = await db.rpc("create_er_discharge_followup", {
    p_visit: visit, p_subject: str(form.get("subject")), p_assigned: str(form.get("assigned")), p_due: str(form.get("due")),
  });
  back(visit, error);
}

export async function logDischargeContact(visit: string, task: string, form: FormData) {
  await requireRole(CLINICAL);
  const db = await createClient();
  const { error } = await db.rpc("record_er_discharge_contact", {
    p_visit: visit, p_task: task, p_outcome: str(form.get("outcome")), p_note: str(form.get("note")),
  });
  back(visit, error);
}

export async function prepareDischarge(visit: string, version: string | null, form: FormData) {
  await requireRole(CLINICAL);
  const db = await createClient();
  const { error } = await db.rpc("save_er_discharge_preparation", {
    p_visit: visit, p_version: version, p_documents: form.get("documents") === "on",
    p_instructions: str(form.get("instructions")), p_appointment: str(form.get("appointment")),
    p_transport: str(form.get("transport")),
  });
  redirect(`/urgences/${visit}?${error ? `erreur=${encodeURIComponent(error.message)}` : "ok=preparation"}#sortie`);
}

export async function orientAmbulatory(visit: string, version: string | null, form: FormData) {
  await requireRole(["medecin"]);
  const db = await createClient();
  const { error } = await db.rpc("record_er_ambulatory_orientation", {
    p_visit: visit, p_version: version, p_destination: str(form.get("destination")),
    p_protocol: str(form.get("protocol")), p_eligibility: str(form.get("eligibility")),
  });
  redirect(`/urgences/${visit}?${error ? `erreur=${encodeURIComponent(error.message)}` : "ok=ambulatoire"}#ambulatoire`);
}
