"use server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str, toInt } from "@/lib/format";
import { sendTestMessage } from "@/lib/messaging";
import { traceCall } from "@/lib/connector-trace";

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
    patient_channel_choice: f.get("patient_channel_choice") === "1",
    care_kinds: f.getAll("care_kinds").map(String).filter((k) => ["vaccin", "cpn", "suivi", "resultat"].includes(k)),
    send_from: toInt(f.get("send_from"), 8), send_until: toInt(f.get("send_until"), 20),
    turn_notice: f.get("turn_notice") === "1", turn_rank: Math.min(10, Math.max(1, toInt(f.get("turn_rank"), 2))),
    ...Object.fromEntries(["template_vaccin", "template_cpn", "template_suivi", "template_resultat", "template_tour"].flatMap((k) => { const v = str(f.get(k)); return v ? [[k, v.replace(/\s+/g, " ")]] : []; })),
    ...(str(f.get("satisfaction_template")) ? { satisfaction_template: str(f.get("satisfaction_template"))!.replace(/\s+/g, " ") } : {}),
  }, { onConflict: "clinic_id" });
  if (error) redirect(`/parametres/messages?erreur=${encodeURIComponent(error.message)}`);
  redirect("/parametres/messages?ok=1");
}

export async function sendTestSms(f: FormData) {
  const staff = await requireRole(["admin"]);
  const supabase = await createClient();
  const phone = (str(f.get("phone")) ?? "").replace(/\s/g, "");
  if (!/^\+?\d{9,15}$/.test(phone)) redirect(`/parametres/messages?erreur=${encodeURIComponent("Numéro de téléphone invalide.")}`);
  const { data: s } = await supabase.from("messaging_settings").select("clinic_id, mode, channel, endpoint, sender").maybeSingle();
  if (!s || s.mode === "desactive") redirect(`/parametres/messages?erreur=${encodeURIComponent("Enregistrez d'abord un mode d'envoi.")}`);
  const t0 = Date.now();
  const r = await sendTestMessage(s!, phone, `Message d'essai de Gravity Santé pour ${staff.clinic.name}.`);
  const ok = r.status !== "echec";
  await traceCall(s!.mode === "orange" ? "sms_orange" : "sms", "message d'essai", ok, Date.now() - t0, ok ? (r.status === "simule" ? "Simulé : aucun message envoyé" : `Envoyé (référence ${r.ref ?? "—"})`) : r.error ?? "échec");
  redirect(`/parametres/messages?${ok ? `essai=${r.status}` : `erreur=${encodeURIComponent(r.error ?? "Échec de l'envoi")}`}`);
}
