"use server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";

export async function setPreparation(appointment: string, week: string, complete: boolean) {
  await requireRole(["admin","medecin","infirmier","secretariat"]);
  const db = await createClient();
  const { error } = await db.rpc("set_appointment_preparation", {
    p_appointment: appointment, p_complete: complete,
  });
  redirect(`/secretariat/agendas?${new URLSearchParams({ semaine: week, ...(error ? { erreur: "1" } : { ok: "1" }) })}`);
}
