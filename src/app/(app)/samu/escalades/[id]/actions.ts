"use server";

import { redirect } from "next/navigation";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export async function manageEscalation(id: string, team: "samu" | "urgences", step: "prise_en_charge" | "cloture", form: FormData) {
  await requireRole(["admin","medecin","infirmier","direction"]);
  const { error } = await (await createClient()).rpc("manage_samu_escalation", {
    p_incident: id, p_team: team, p_step: step, p_reason: String(form.get("reason") ?? ""),
  });
  const query = new URLSearchParams({ equipe: team, ...(error ? { erreur: error.message } : { ok: step }) });
  redirect(`/samu/escalades/${id}?${query}`);
}
