"use server";
import { redirect } from "next/navigation";
import { createServiceClient } from "@/lib/supabase/server";
import { portalSession } from "@/lib/portal";

export async function savePrefs(f: FormData) {
  const s = await portalSession();
  if (!s) redirect("/portail?erreur=session");
  const db = createServiceClient();
  const { data: set } = await db.from("messaging_settings").select("patient_channel_choice").eq("clinic_id", s.clinic_id).maybeSingle();
  const channel = set?.patient_channel_choice && f.get("channel") === "whatsapp" ? "whatsapp" : "sms";
  const all = f.get("none") !== "on";
  const { error } = await db.from("patient_contact_prefs").upsert({ patient_id: s.patient_id, clinic_id: s.clinic_id, channel, appointment_reminders: all && f.get("appointment_reminders") === "on", care_reminders: all && f.get("care_reminders") === "on", results_notice: all && f.get("results_notice") === "on", updated_at: new Date().toISOString() }, { onConflict: "patient_id" });
  // « ne plus rien recevoir » rejoint le refus déjà pris en compte par tous les envois automatiques
  await db.from("patients").update({ reminders_opt_out: !all }).eq("id", s.patient_id).eq("clinic_id", s.clinic_id);
  redirect(`/portail/preferences?${error ? "erreur=1" : "ok=1"}`);
}
