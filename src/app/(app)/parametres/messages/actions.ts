"use server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str, toInt } from "@/lib/format";

export async function saveMessaging(f: FormData) {
  await requireRole(["admin"]);
  const supabase = await createClient();
  const template = (str(f.get("template")) ?? "").replace(/\s+/g, " ");
  if (!template.includes("{date}") || !template.includes("{heure}")) redirect(`/parametres/messages?erreur=${encodeURIComponent("Le message doit contenir {date} et {heure}.")}`);
  const st = str(f.get("satisfaction_template"));
  if (st && !st.includes("{lien}")) redirect(`/parametres/messages?erreur=${encodeURIComponent("Le message de satisfaction doit contenir {lien}.")}`);
  const { error } = await supabase.from("messaging_settings").upsert({
    mode: String(f.get("mode") ?? "simulation"), channel: String(f.get("channel") ?? "sms"), endpoint: str(f.get("endpoint")),
    sender: str(f.get("sender")), hours_before: toInt(f.get("hours_before"), 36), template,
    satisfaction_enabled: f.get("satisfaction_enabled") === "1",
    ...(str(f.get("satisfaction_template")) ? { satisfaction_template: str(f.get("satisfaction_template"))!.replace(/\s+/g, " ") } : {}),
  }, { onConflict: "clinic_id" });
  if (error) redirect(`/parametres/messages?erreur=${encodeURIComponent(error.message)}`);
  redirect("/parametres/messages?ok=1");
}
