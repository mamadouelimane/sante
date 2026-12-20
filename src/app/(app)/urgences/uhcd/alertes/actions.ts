"use server";

import { redirect } from "next/navigation";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export async function saveAlertThresholds(form: FormData) {
  const staff = await requireRole(["admin"]);
  const delay = Number(form.get("delay_minutes"));
  const critical = Number(form.get("critical_minutes"));
  const valid = (value: number) => Number.isInteger(value) && value >= 1 && value <= 1440;
  const path = "/urgences/uhcd/alertes?reglage=";
  if (!valid(delay) || !valid(critical)) redirect(path + "erreur");

  const supabase = await createClient();
  const { error } = await supabase.from("uhcd_alert_thresholds").upsert({
    clinic_id: staff.clinic_id, delay_minutes: delay, critical_minutes: critical,
  });
  redirect(path + (error ? "erreur" : "ok"));
}
