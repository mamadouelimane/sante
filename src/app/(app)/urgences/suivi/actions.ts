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
