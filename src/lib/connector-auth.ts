import { createHash } from "node:crypto";

// Authentification des connecteurs externes, uniquement par variables d'environnement du serveur.
// Pour un préfixe P (ex. GRAVITY_CSU) :
//   - OAuth 2.0 « client credentials » : P_CLIENT_ID, P_CLIENT_SECRET, P_TOKEN_URL (et P_SCOPE facultatif)
//   - ou jeton fixe : P_TOKEN (Bearer, « ApiToken » DHIS2 si d2pat_…, Basic si « identifiant:motdepasse »)
// Le jeton OAuth est gardé en mémoire jusqu'à 60 s avant son expiration.

export type AuthMode = "oauth2" | "token" | "absent";
const cache = new Map<string, { value: string; until: number }>();

export function authMode(prefix: string): AuthMode {
  const e = process.env;
  if (e[`${prefix}_CLIENT_ID`] && e[`${prefix}_CLIENT_SECRET`] && e[`${prefix}_TOKEN_URL`]) return "oauth2";
  if (e[`${prefix}_TOKEN`]) return "token";
  return "absent";
}

/** Description sans secret, pour l'écran de paramétrage. */
export function describeAuth(prefix: string) {
  const m = authMode(prefix);
  if (m === "oauth2") return { mode: m, label: `OAuth 2.0 (${process.env[`${prefix}_CLIENT_ID`]!.slice(0, 4)}…, ${new URL(process.env[`${prefix}_TOKEN_URL`]!).host})` };
  if (m === "token") return { mode: m, label: `Jeton ${prefix}_TOKEN` };
  return { mode: m, label: `Aucun identifiant (${prefix}_TOKEN ou ${prefix}_CLIENT_ID / _CLIENT_SECRET / _TOKEN_URL)` };
}

function staticHeader(token: string) {
  if (token.startsWith("d2pat_")) return `ApiToken ${token}`;
  if (/^[^\s:]+:[^\s]+$/.test(token) && !token.startsWith("ey")) return `Basic ${Buffer.from(token).toString("base64")}`;
  return `Bearer ${token}`;
}

/** Obtient un jeton OAuth 2.0 (client credentials, RFC 6749 §4.4) ; l'erreur ne contient jamais de secret. */
export async function oauthToken(tokenUrl: string, clientId: string, secret: string, scope?: string | null, timeoutMs = 10_000) {
  const key = `${tokenUrl}|${clientId}|${scope ?? ""}|${createHash("sha256").update(secret).digest("hex")}`;
  const hit = cache.get(key);
  if (hit && hit.until > Date.now()) return hit.value;
  const body = new URLSearchParams({ grant_type: "client_credentials" });
  if (scope) body.set("scope", scope);
  let r: Response;
  try {
    r = await fetch(tokenUrl, {
      method: "POST", cache: "no-store", signal: AbortSignal.timeout(timeoutMs),
      headers: { Authorization: `Basic ${Buffer.from(`${encodeURIComponent(clientId)}:${encodeURIComponent(secret)}`).toString("base64")}`, "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body,
    });
  } catch (e) {
    throw new Error((e as Error).name === "TimeoutError" ? "Serveur d'autorisation : pas de réponse" : `Serveur d'autorisation injoignable : ${(e as Error).message}`.slice(0, 200));
  }
  const j = (await r.json().catch(() => null)) as { access_token?: string; expires_in?: number; token_type?: string; error?: string; error_description?: string } | null;
  if (!r.ok || !j?.access_token) throw new Error(`Autorisation refusée (HTTP ${r.status}${j?.error ? ` : ${j.error}` : ""})`);
  const value = `${j.token_type && j.token_type.toLowerCase() !== "bearer" ? j.token_type : "Bearer"} ${j.access_token}`;
  cache.set(key, { value, until: Date.now() + Math.max(30, (j.expires_in ?? 3600) - 60) * 1000 });
  return value;
}

/** En-tête Authorization pour le préfixe donné, ou erreur explicite. */
export async function authorization(prefix: string, timeoutMs?: number): Promise<string> {
  const e = process.env;
  const m = authMode(prefix);
  if (m === "oauth2") return oauthToken(e[`${prefix}_TOKEN_URL`]!, e[`${prefix}_CLIENT_ID`]!, e[`${prefix}_CLIENT_SECRET`]!, e[`${prefix}_SCOPE`], timeoutMs);
  if (m === "token") return staticHeader(e[`${prefix}_TOKEN`]!);
  throw new Error(`Identifiants absents du serveur (${prefix}_TOKEN, ou ${prefix}_CLIENT_ID, ${prefix}_CLIENT_SECRET et ${prefix}_TOKEN_URL)`);
}

export function clearAuthCache() { cache.clear(); }
