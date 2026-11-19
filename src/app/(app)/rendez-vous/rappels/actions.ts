"use server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { runReminders } from "@/lib/messaging";

/** Prépare les rappels de l'établissement et envoie ceux en attente, sans attendre la tâche du soir. */
export async function sendNow() {
  const staff = await requireRole(["admin", "accueil"]);
  const supabase = await createClient();
  let err: string | null = null;
  const r = await runReminders(staff.clinic_id, async () => {
    const { data, error } = await supabase.rpc("queue_appointment_reminders", { p_clinic: staff.clinic_id });
    if (error) err = error.message;
    return (data as number) ?? 0;
  });
  if (err) redirect(`/rendez-vous/rappels?erreur=${encodeURIComponent(err)}`);
  redirect(`/rendez-vous/rappels?prepares=${r.queued}&envoyes=${r.sent}&simules=${r.simulated}&echecs=${r.failed}`);
}
