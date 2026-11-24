import crypto from "node:crypto";
import { unseal } from "./secrets";

/**
 * Paiement mobile : Wave (API Checkout) et Orange Money (Web Payment, developer.orange.com).
 * En mode « test », aucun appel n'est fait aux opérateurs : le lien mène à une page
 * de paiement simulé de Gravity Santé. Le reste du parcours (confirmation, écriture du
 * paiement, notification, rapprochement) est identique.
 */
export type Provider = "wave" | "orange_money";
export type Account = { provider: Provider; mode: "test" | "live"; enabled: boolean; api_key: string | null; webhook_secret: string | null; merchant_key: string | null };
export type Session = { ref: string; url: string; notifToken?: string; expiresAt?: string };

/**
 * Identifiants effectifs d'un compte : variables d'environnement du serveur d'abord
 * (GRAVITY_WAVE_API_KEY, GRAVITY_WAVE_WEBHOOK_SECRET, GRAVITY_ORANGE_MONEY_CLIENT_ID / _CLIENT_SECRET / _MERCHANT_KEY,
 * utiles en installation souveraine d'un seul établissement), sinon valeurs saisies dans l'application, déchiffrées.
 */
export function resolveAccount<T extends Partial<Account> & { provider: Provider }>(acc: T): T & { source: "env" | "base" } {
  const e = process.env;
  if (acc.provider === "wave" && e.GRAVITY_WAVE_API_KEY)
    return { ...acc, api_key: e.GRAVITY_WAVE_API_KEY, webhook_secret: e.GRAVITY_WAVE_WEBHOOK_SECRET ?? unseal(acc.webhook_secret), source: "env" };
  if (acc.provider === "orange_money" && e.GRAVITY_ORANGE_MONEY_CLIENT_ID && e.GRAVITY_ORANGE_MONEY_CLIENT_SECRET)
    return { ...acc, api_key: `${e.GRAVITY_ORANGE_MONEY_CLIENT_ID}:${e.GRAVITY_ORANGE_MONEY_CLIENT_SECRET}`, merchant_key: e.GRAVITY_ORANGE_MONEY_MERCHANT_KEY ?? unseal(acc.merchant_key), source: "env" };
  return { ...acc, api_key: unseal(acc.api_key), webhook_secret: unseal(acc.webhook_secret), merchant_key: unseal(acc.merchant_key), source: "base" };
}

export const PROVIDER_LABEL: Record<Provider, string> = { wave: "Wave", orange_money: "Orange Money" };

const WAVE = process.env.WAVE_API_BASE || "https://api.wave.com/v1";
const OM_TOKEN = process.env.ORANGE_TOKEN_URL || "https://api.orange.com/oauth/v3/token";
const OM_BASE = process.env.ORANGE_MONEY_BASE || "https://api.orange.com/orange-money-webpay/sn/v1";

export function appUrl(origin?: string | null) {
  return (process.env.APP_URL || origin || "http://localhost:3000").replace(/\/$/, "");
}

/** Vérifie l'en-tête Wave-Signature : t=<horodatage>,v1=<hmac hex> sur horodatage + corps brut. */
export function verifyWaveSignature(secret: string, header: string | null, rawBody: string, now = Date.now()) {
  if (!header) return false;
  const parts = header.split(",").map((x) => x.trim().split("="));
  const t = parts.find(([k]) => k === "t")?.[1];
  const sigs = parts.filter(([k]) => k === "v1").map(([, v]) => v);
  if (!t || !sigs.length) return false;
  if (Math.abs(now / 1000 - Number(t)) > 300) return false; // rejeu : 5 minutes
  const expected = crypto.createHmac("sha256", secret).update(t + rawBody).digest("hex");
  return sigs.some((s) => s.length === expected.length && crypto.timingSafeEqual(Buffer.from(s), Buffer.from(expected)));
}

export function signWave(secret: string, rawBody: string, t = Math.floor(Date.now() / 1000)) {
  return `t=${t},v1=${crypto.createHmac("sha256", secret).update(t + rawBody).digest("hex")}`;
}

export async function createSession(acc: Account, req: { id: string; amount: number; publicToken: string; invoiceNumber: number }, base: string): Promise<Session> {
  if (acc.mode === "test") return { ref: `test_${req.id}`, url: `${base}/payer/${req.publicToken}` };
  if (acc.provider === "wave") {
    const r = await fetch(`${WAVE}/checkout/sessions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${acc.api_key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        amount: String(req.amount), currency: "XOF", client_reference: req.id,
        success_url: `${base}/payer/${req.publicToken}?retour=ok`, error_url: `${base}/payer/${req.publicToken}?retour=erreur`,
      }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.wave_launch_url) throw new Error(`Wave : ${j.message ?? j.code ?? r.status}`);
    return { ref: j.id, url: j.wave_launch_url, expiresAt: j.when_expires };
  }
  const token = await omToken(acc);
  const r = await fetch(`${OM_BASE}/webpayment`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      merchant_key: acc.merchant_key, currency: "XOF", order_id: req.id, amount: req.amount,
      return_url: `${base}/payer/${req.publicToken}?retour=ok`, cancel_url: `${base}/payer/${req.publicToken}?retour=annule`,
      notif_url: `${base}/api/paiements/orange-money/${req.id}`, lang: "fr", reference: `Facture ${req.invoiceNumber}`,
    }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.payment_url) throw new Error(`Orange Money : ${j.message ?? r.status}`);
  return { ref: j.pay_token, url: j.payment_url, notifToken: j.notif_token };
}

async function omToken(acc: Account) {
  const r = await fetch(OM_TOKEN, {
    method: "POST",
    headers: { Authorization: `Basic ${Buffer.from(acc.api_key ?? "").toString("base64")}`, "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: "grant_type=client_credentials",
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error(`Orange Money : authentification refusée (${r.status})`);
  return j.access_token as string;
}

/** Interroge l'opérateur (rapprochement si une notification s'est perdue). */
export async function fetchStatus(acc: Account, req: { id: string; provider_ref: string; amount: number }):
  Promise<{ state: "payee" | "en_attente" | "echouee" | "expiree"; tx?: string; amount?: number; raw?: unknown }> {
  if (acc.mode === "test") return { state: "en_attente" };
  if (acc.provider === "wave") {
    const r = await fetch(`${WAVE}/checkout/sessions/${req.provider_ref}`, { headers: { Authorization: `Bearer ${acc.api_key}` } });
    const j = await r.json();
    if (!r.ok) throw new Error(`Wave : ${j.message ?? r.status}`);
    if (j.payment_status === "succeeded") return { state: "payee", tx: j.transaction_id, amount: Number(j.amount), raw: j };
    if (j.checkout_status === "expired") return { state: "expiree", raw: j };
    if (j.payment_status === "cancelled") return { state: "echouee", raw: j };
    return { state: "en_attente", raw: j };
  }
  const token = await omToken(acc);
  const r = await fetch(`${OM_BASE}/transactionstatus`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ order_id: req.id, amount: req.amount, pay_token: req.provider_ref }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(`Orange Money : ${j.message ?? r.status}`);
  if (j.status === "SUCCESS") return { state: "payee", tx: j.txnid, amount: req.amount, raw: j };
  if (j.status === "FAILED") return { state: "echouee", raw: j };
  if (j.status === "EXPIRED") return { state: "expiree", raw: j };
  return { state: "en_attente", raw: j };
}

/** Vérifie les identifiants auprès de l'opérateur sans créer de paiement. */
export async function testCredentials(acc: Account): Promise<{ ok: boolean; detail: string }> {
  try {
    if (acc.provider === "wave") {
      if (!acc.api_key) return { ok: false, detail: "Clé API Wave absente" };
      const r = await fetch(`${WAVE}/checkout/sessions/search?client_reference=gravity-sante-essai`, { headers: { Authorization: `Bearer ${acc.api_key}` }, signal: AbortSignal.timeout(10_000) });
      if (r.status === 401 || r.status === 403) return { ok: false, detail: `Clé refusée par Wave (HTTP ${r.status})` };
      return { ok: r.status < 500, detail: `Wave répond (HTTP ${r.status})` };
    }
    if (!acc.api_key?.includes(":")) return { ok: false, detail: "client_id:client_secret absent" };
    await omToken(acc);
    return { ok: true, detail: "Authentification Orange Money acceptée" };
  } catch (e) {
    return { ok: false, detail: (e as Error).message.slice(0, 200) };
  }
}
