"use server";

import { redirect } from "next/navigation";
import { str } from "@/lib/format";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { CLINICAL } from "@/lib/types";

export async function recordSpecialtyContact(exam: string, specialty: string, horizon: number, form: FormData) {
  await requireRole(CLINICAL);
  const db = await createClient();
  const { error } = await db.from("specialty_followup_contacts").insert({
    exam_id: exam, outcome: str(form.get("outcome")), next_attempt: str(form.get("next_attempt")),
  });
  redirect(`/specialites/suivis?${new URLSearchParams({
    specialite: specialty, horizon: String(horizon), ...(error ? { erreur: "Le contact n’a pas été enregistré." } : { ok: "1" }),
  })}#suivi-${exam}`);
}
