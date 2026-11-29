"use server";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { queueVaccineReminders, runReminders } from "@/lib/messaging";

/** Prépare les rappels de l'établissement et envoie ceux en attente, sans attendre la tâche du soir. */
export async function sendNow() {
  const staff = await requireRole(["admin", "accueil"]);
  const supabase = await createClient();
  let err: string | null = null;
  const h = await headers();
  const base = process.env.NEXT_PUBLIC_SITE_URL ?? `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
  const r = await runReminders(staff.clinic_id, async (db) => {
    const { data, error } = await supabase.rpc("queue_appointment_reminders", { p_clinic: staff.clinic_id });
    if (error) err = error.message;
    const { data: s, error: e2 } = await supabase.rpc("queue_satisfaction", { p_clinic: staff.clinic_id, p_base: base });
    if (e2) err = e2.message;
    const { data: c, error: e3 } = await supabase.rpc("queue_care_reminders", { p_clinic: staff.clinic_id });
    if (e3) err = e3.message;
    let v = 0;
    try { v = await queueVaccineReminders(db, staff.clinic_id); } catch (e) { err = (e as Error).message; }
    return ((data as number) ?? 0) + ((s as number) ?? 0) + ((c as number) ?? 0) + v;
  });
  if (err) redirect(`/rendez-vous/rappels?erreur=${encodeURIComponent(err)}`);
  redirect(`/rendez-vous/rappels?prepares=${r.queued}&envoyes=${r.sent}&simules=${r.simulated}&echecs=${r.failed}${r.deferred ? `&reportes=${r.deferred}` : ""}`);
}
