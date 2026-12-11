import { createServiceClient } from "./supabase/server";
import { oauthToken } from "./connector-auth";
import { dispatchAppointmentWhatsApp, whatsappAppointmentsEnabled } from "./whatsapp-appointments";
import { SCHEDULE } from "./vaccines";

// Envoi des rappels : passerelle HTTPS générique (agrégateur SMS sénégalais ou WhatsApp Business)
// ou simulation. Le jeton de la passerelle est lu dans GRAVITY_SMS_TOKEN (jamais en base).
// Contrat : POST {adresse} { to, message, channel, sender } → 200/201/202 { id } ; toute autre réponse = échec.

export const MSG_STATUS: Record<string, { label: string; tone: "ok" | "info" | "warn" | "danger" | "neutral" }> = {
  a_envoyer: { label: "En attente", tone: "info" }, envoye: { label: "Envoyé", tone: "ok" }, simule: { label: "Simulé", tone: "neutral" },
  echec: { label: "Échec", tone: "danger" }, annule: { label: "Annulé", tone: "neutral" },
};
export const PLACEHOLDERS = ["{prenom}", "{date}", "{heure}", "{medecin}", "{etablissement}", "{telephone}"];

type Settings = { clinic_id: string; mode: string; channel: string; endpoint: string | null; sender: string | null };
type Msg = { id: string; clinic_id: string; to_phone: string; body: string; channel: string };

// API SMS d'Orange (developer.orange.com, « SMS Sénégal ») : OAuth 2.0 client credentials puis
// POST {base}/outbound/{expéditeur}/requests. Identifiants : ORANGE_SMS_CLIENT_ID, ORANGE_SMS_CLIENT_SECRET,
// numéro expéditeur ORANGE_SMS_SENDER (ex. tel:+2210000), jamais en base.
const ORANGE_SMS_BASE = () => (process.env.ORANGE_SMS_BASE || "https://api.orange.com/smsmessaging/v1").replace(/\/$/, "");
const ORANGE_TOKEN = () => process.env.ORANGE_TOKEN_URL || "https://api.orange.com/oauth/v3/token";
export const orangeSmsConfigured = () => !!(process.env.ORANGE_SMS_CLIENT_ID && process.env.ORANGE_SMS_CLIENT_SECRET && process.env.ORANGE_SMS_SENDER);
export function msisdn(phone: string) {
  const d = phone.replace(/[^\d+]/g, "").replace(/^00/, "+");
  if (d.startsWith("+")) return `tel:${d}`;
  return `tel:+221${d.replace(/^221/, "")}`;
}
async function sendOrange(s: Settings, m: Msg): Promise<{ status: "envoye" | "echec"; ref: string | null; error: string | null }> {
  if (!orangeSmsConfigured()) return { status: "echec", ref: null, error: "Identifiants Orange absents du serveur (ORANGE_SMS_CLIENT_ID, ORANGE_SMS_CLIENT_SECRET, ORANGE_SMS_SENDER)" };
  try {
    const auth = await oauthToken(ORANGE_TOKEN(), process.env.ORANGE_SMS_CLIENT_ID!, process.env.ORANGE_SMS_CLIENT_SECRET!);
    const sender = process.env.ORANGE_SMS_SENDER!.startsWith("tel:") ? process.env.ORANGE_SMS_SENDER! : `tel:${process.env.ORANGE_SMS_SENDER}`;
    const res = await fetch(`${ORANGE_SMS_BASE()}/outbound/${encodeURIComponent(sender)}/requests`, {
      method: "POST", cache: "no-store", signal: AbortSignal.timeout(10_000),
      headers: { Authorization: auth, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ outboundSMSMessageRequest: { address: msisdn(m.to_phone), senderAddress: sender, ...(s.sender ? { senderName: s.sender } : {}), outboundSMSTextMessage: { message: m.body } } }),
    });
    const j = await res.json().catch(() => null) as { outboundSMSMessageRequest?: { resourceURL?: string }; requestError?: { serviceException?: { text?: string }; policyException?: { text?: string } } } | null;
    if (res.status === 201 || res.status === 200) return { status: "envoye", ref: (j?.outboundSMSMessageRequest?.resourceURL ?? "").split("/").pop()?.slice(0, 100) || null, error: null };
    const why = j?.requestError?.serviceException?.text ?? j?.requestError?.policyException?.text;
    return { status: "echec", ref: null, error: `Orange : HTTP ${res.status}${why ? ` — ${why}` : ""}`.slice(0, 200) };
  } catch (e) {
    return { status: "echec", ref: null, error: `Orange : ${(e as Error).message}`.slice(0, 200) };
  }
}

async function sendOne(s: Settings, m: Msg): Promise<{ status: "envoye" | "simule" | "echec"; ref: string | null; error: string | null }> {
  if (s.mode === "simulation") return { status: "simule", ref: null, error: null };
  if (s.mode === "orange") return sendOrange(s, m);
  const token = process.env.GRAVITY_SMS_TOKEN;
  if (!s.endpoint) return { status: "echec", ref: null, error: "Adresse de la passerelle non configurée" };
  if (!token) return { status: "echec", ref: null, error: "Jeton manquant sur le serveur (GRAVITY_SMS_TOKEN)" };
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 10_000);
  try {
    const res = await fetch(s.endpoint, {
      method: "POST", signal: ctl.signal, cache: "no-store",
      headers: { "Content-Type": "application/json", Accept: "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ to: m.to_phone, message: m.body, channel: m.channel, sender: s.sender }),
    });
    const body = await res.json().catch(() => null) as { id?: unknown } | null;
    if (res.status >= 200 && res.status < 300) return { status: "envoye", ref: body && typeof body.id === "string" ? body.id.slice(0, 100) : null, error: null };
    return { status: "echec", ref: null, error: `Passerelle : HTTP ${res.status}` };
  } catch (e) {
    return { status: "echec", ref: null, error: (e as Error).name === "AbortError" ? "Passerelle : pas de réponse en 10 s" : `Passerelle injoignable : ${(e as Error).message}`.slice(0, 200) };
  } finally { clearTimeout(t); }
}

/** Message d'essai envoyé directement (écran de paramétrage), hors file d'attente. */
export async function sendTestMessage(s: Settings, phone: string, body: string) {
  return sendOne(s, { id: "test", clinic_id: s.clinic_id, to_phone: phone, body, channel: s.channel });
}

/** Prépare puis envoie les rappels en attente (un établissement, ou tous si clinicId est nul). */
/** Types de rappels de soins activables par l'établissement. */
export const CARE_KINDS: Record<string, { label: string; field: string; placeholders: string }> = {
  vaccin: { label: "Vaccins de l'enfant (calendrier PEV)", field: "template_vaccin", placeholders: "{prenom} {vaccins} {date} {etablissement} {telephone}" },
  cpn: { label: "Consultations prénatales (veille de la prochaine CPN)", field: "template_cpn", placeholders: "{prenom} {date} {etablissement} {telephone}" },
  suivi: { label: "Examens spécialisés de suivi (diabète, tension, greffe…)", field: "template_suivi", placeholders: "{prenom} {examen} {date} {etablissement} {telephone}" },
  resultat: { label: "Résultats d'analyses disponibles (examen non nommé, jamais pour un dossier protégé)", field: "template_resultat", placeholders: "{prenom} {etablissement} {telephone}" },
};

type Candidate = { clinic_id: string; patient_id: string; first_name: string; birth_date: string; phone: string; channel: string; template: string; clinic_name: string; clinic_phone: string | null; given: string[] };

/** Rappels de vaccins : doses du calendrier PEV non faites, dues dans les 2 jours ou en retard de moins de 4 semaines. */
export async function queueVaccineReminders(db: Pick<ReturnType<typeof createServiceClient>, "rpc" | "from">, clinicId: string | null, today = new Date()) {
  const { data, error } = await db.rpc("vaccine_reminder_candidates", { p_clinic: clinicId });
  if (error) throw new Error(error.message);
  const day = (d: Date) => d.toISOString().slice(0, 10);
  const t0 = new Date(`${day(today)}T00:00:00Z`).getTime();
  const rows: Record<string, unknown>[] = [];
  for (const c of (data ?? []) as Candidate[]) {
    const birth = new Date(`${c.birth_date}T00:00:00Z`).getTime();
    const due = new Map<string, string[]>();
    for (const d of SCHEDULE) {
      if (d.vaccine === "HPV" || c.given.includes(`${d.vaccine}:${d.dose}`)) continue;
      const at = birth + d.age * 86_400_000;
      if (at < t0 - 28 * 86_400_000 || at > t0 + 2 * 86_400_000) continue;
      const key = day(new Date(Math.max(at, t0 + 86_400_000)));
      due.set(key, [...(due.get(key) ?? []), d.label]);
    }
    for (const [date, labels] of due) {
      const body = c.template.replace("{prenom}", c.first_name).replace("{vaccins}", labels.join(", ")).replace("{date}", date.split("-").reverse().join("/"))
        .replace("{etablissement}", c.clinic_name).replace("{telephone}", c.clinic_phone ?? "").slice(0, 640);
      rows.push({ clinic_id: c.clinic_id, patient_id: c.patient_id, kind: "rappel_vaccin", channel: c.channel, to_phone: c.phone, body, dedupe_key: `vaccin:${c.patient_id}:${date}` });
    }
  }
  if (!rows.length) return 0;
  const { data: ins, error: e2 } = await db.from("outbound_messages").upsert(rows, { onConflict: "dedupe_key", ignoreDuplicates: true }).select("id");
  if (e2) throw new Error(e2.message);
  return (ins ?? []).length;
}

/** Heure de Dakar (UTC+0) dans la plage d'envoi de l'établissement. */
export const inSendWindow = (from: number, until: number, now = new Date()) => now.getUTCHours() >= from && now.getUTCHours() < until;

export async function runReminders(clinicId: string | null, prepare: (db: ReturnType<typeof createServiceClient>) => Promise<number>) {
  const db = createServiceClient();
  const queued = await prepare(db);
  let q = db.from("outbound_messages").select("id, clinic_id, to_phone, body, channel, kind, appointment_id").eq("status", "a_envoyer").order("created_at").limit(200);
  if (clinicId) q = q.eq("clinic_id", clinicId);
  if (!whatsappAppointmentsEnabled()) q = q.neq("kind", "confirmation_rdv");
  const { data: pending } = await q;
  const ids = [...new Set((pending ?? []).map((m) => m.clinic_id))];
  const { data: settings } = ids.length ? await db.from("messaging_settings").select("clinic_id, mode, channel, endpoint, sender, send_from, send_until").in("clinic_id", ids) : { data: [] };
  const { data: senders } = ids.length && whatsappAppointmentsEnabled()
    ? await db.from("clinics").select("id,whatsapp_phone_id").in("id", ids).is("suspended_at", null)
    : { data: [] };
  const whatsapp = new Map((senders ?? []).map((clinic) => [clinic.id, clinic.whatsapp_phone_id]));
  const by = new Map((settings ?? []).map((s) => [s.clinic_id, s as Settings & { send_from: number; send_until: number }]));
  const out = { queued, sent: 0, simulated: 0, failed: 0, deferred: 0 };
  for (const m of pending ?? []) {
    const s = by.get(m.clinic_id);
    const sender = whatsapp.get(m.clinic_id);
    if (m.kind === "confirmation_rdv" || (sender && m.kind === "rappel_rdv")) {
      if (!sender || !inSendWindow(s?.send_from ?? 8, s?.send_until ?? 20)) { out.deferred++; continue; }
      const result = await dispatchAppointmentWhatsApp(db, sender, m);
      if (result !== "cancelled") out[result]++;
      continue;
    }
    if (!s || s.mode === "desactive") continue;
    // hors de la plage horaire de l'établissement, le message attend le prochain passage
    if (!inSendWindow(s.send_from ?? 8, s.send_until ?? 20)) { out.deferred++; continue; }
    const r = await sendOne(s, m);
    await db.rpc("mark_message", { p_id: m.id, p_status: r.status, p_ref: r.ref, p_error: r.error });
    if (r.status === "envoye") out.sent++; else if (r.status === "simule") out.simulated++; else out.failed++;
  }
  return out;
}
