import type { createServiceClient } from "./supabase/server";

type Db = ReturnType<typeof createServiceClient>;
type Message = { id: string; clinic_id: string; to_phone: string; kind: string; appointment_id: string | null };
export const whatsappAppointmentsEnabled = () => !!(
  process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_CONFIRM_TEMPLATE && process.env.WHATSAPP_REMINDER_TEMPLATE
);

export async function dispatchAppointmentWhatsApp(db: Db, sender: string, m: Message) {
  const number = m.to_phone;
  const [appointment, state, firstVisit] = await Promise.all([
    db.from("appointments").select("start_at,status,patient_id").eq("id", m.appointment_id ?? "").eq("clinic_id", m.clinic_id).maybeSingle(),
    db.from("whatsapp_first_visits").select("state").eq("clinic_id", m.clinic_id).eq("phone", number).maybeSingle(),
    db.from("first_visit_requests").select("phone,whatsapp_consent_at").eq("appointment_id", m.appointment_id ?? "").eq("clinic_id", m.clinic_id).maybeSingle(),
  ]);
  if (appointment.error || state.error || firstVisit.error) return "deferred";
  const a = appointment.data;
  if (!a || a.status !== "prevu" || Date.parse(a.start_at) <= Date.now() || state.data?.state === "stop") {
    await db.rpc("mark_message", { p_id: m.id, p_status: "annule", p_ref: null, p_error: "Rendez-vous inactif ou accord retiré" });
    return "cancelled";
  }
  const first = firstVisit.data;
  const { data: prefs, error: preferenceError } = await db.from("patient_contact_prefs").select("channel,appointment_reminders")
    .eq("clinic_id", m.clinic_id).eq("patient_id", a.patient_id).maybeSingle();
  const { data: patient, error: patientError } = await db.from("patients").select("reminders_opt_out,deceased_at")
    .eq("clinic_id", m.clinic_id).eq("id", a.patient_id).maybeSingle();
  if (preferenceError || patientError) return "deferred";
  const consent = first ? !!first.whatsapp_consent_at && first.phone === number : prefs?.channel === "whatsapp";
  if (!consent || !patient || patient.reminders_opt_out || patient.deceased_at || (m.kind === "rappel_rdv" && prefs?.appointment_reminders === false)) {
    await db.rpc("mark_message", { p_id: m.id, p_status: "annule", p_ref: null, p_error: "Accord WhatsApp absent ou rappels désactivés" });
    return "cancelled";
  }
  const name = m.kind === "confirmation_rdv" ? process.env.WHATSAPP_CONFIRM_TEMPLATE : process.env.WHATSAPP_REMINDER_TEMPLATE;
  if (!name || !process.env.WHATSAPP_TOKEN) return "deferred";
  const { data: claim, error: claimError } = await db.from("outbound_messages").update({ attempts: 1, channel: "whatsapp" })
    .eq("id", m.id).eq("status", "a_envoyer").eq("attempts", 0).select("id").maybeSingle();
  if (claimError || !claim) return "deferred";
  const at = new Date(a.start_at);
  const date = at.toLocaleDateString("fr-FR", { timeZone: "Africa/Dakar" });
  const time = at.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Dakar" });
  try {
    const response = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(sender)}/messages`, {
      method: "POST", signal: AbortSignal.timeout(9000),
      headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        messaging_product: "whatsapp", to: number.replace(/\D/g, ""), type: "template",
        template: { name, language: { code: process.env.WHATSAPP_TEMPLATE_LANGUAGE || "fr" },
          components: [{ type: "body", parameters: [date, time].map((text) => ({ type: "text", text })) }] },
      }),
    });
    const body = await response.json().catch(() => null);
    const ref = response.ok && typeof body?.messages?.[0]?.id === "string" ? body.messages[0].id : null;
    await db.from("outbound_messages").update({
      status: ref ? "envoye" : "echec", provider_ref: ref,
      sent_at: ref ? new Date().toISOString() : null, error: ref ? null : `WhatsApp HTTP ${response.status}`,
    }).eq("id", m.id).eq("status", "a_envoyer");
    return ref ? "sent" : "failed";
  } catch {
    await db.from("outbound_messages").update({
      status: "echec", error: "Résultat WhatsApp incertain, vérifier avant tout renvoi",
    }).eq("id", m.id).eq("status", "a_envoyer");
    return "failed";
  }
}

export async function sendFirstVisitConfirmation(db: Db, requestId: string) {
  if (!whatsappAppointmentsEnabled()) return;
  const { data: first } = await db.from("first_visit_requests").select("clinic_id,appointment_id").eq("id", requestId).maybeSingle();
  if (!first?.appointment_id) return;
  const { data: clinic } = await db.from("clinics").select("whatsapp_phone_id").eq("id", first.clinic_id).is("suspended_at", null).maybeSingle();
  if (!clinic?.whatsapp_phone_id) return;
  const { data: queued } = await db.from("outbound_messages").select("id,clinic_id,to_phone,kind,appointment_id")
    .eq("appointment_id", first.appointment_id).eq("kind", "confirmation_rdv").eq("status", "a_envoyer").maybeSingle();
  if (queued) await dispatchAppointmentWhatsApp(db, clinic.whatsapp_phone_id, queued);
}
