import { createServiceClient } from "./supabase/server";
import { oauthToken } from "./connector-auth";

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
export async function runReminders(clinicId: string | null, prepare: (db: ReturnType<typeof createServiceClient>) => Promise<number>) {
  const db = createServiceClient();
  const queued = await prepare(db);
  let q = db.from("outbound_messages").select("id, clinic_id, to_phone, body, channel").eq("status", "a_envoyer").order("created_at").limit(200);
  if (clinicId) q = q.eq("clinic_id", clinicId);
  const { data: pending } = await q;
  const ids = [...new Set((pending ?? []).map((m) => m.clinic_id))];
  const { data: settings } = ids.length ? await db.from("messaging_settings").select("clinic_id, mode, channel, endpoint, sender").in("clinic_id", ids) : { data: [] };
  const by = new Map((settings ?? []).map((s) => [s.clinic_id, s as Settings]));
  const out = { queued, sent: 0, simulated: 0, failed: 0 };
  for (const m of (pending ?? []) as Msg[]) {
    const s = by.get(m.clinic_id);
    if (!s || s.mode === "desactive") continue;
    const r = await sendOne(s, m);
    await db.rpc("mark_message", { p_id: m.id, p_status: r.status, p_ref: r.ref, p_error: r.error });
    if (r.status === "envoye") out.sent++; else if (r.status === "simule") out.simulated++; else out.failed++;
  }
  return out;
}
