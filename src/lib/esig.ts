// Signature électronique avancée côté navigateur : ECDSA P-256 / SHA-256 (WebCrypto).
// La clé privée ne quitte le navigateur que chiffrée par le code de signature du praticien.
export type EncryptedKey = { v: 1; kdf: "PBKDF2-SHA256"; iterations: number; salt: string; iv: string; data: string };

const enc = new TextEncoder();
export const b64 = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b instanceof Uint8Array ? b : new Uint8Array(b))));
export const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export const b64url = (b: ArrayBuffer) => b64(b).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

/** Empreinte de la clé publique : SHA-256 du JWK canonique (RFC 7638). */
export async function jwkThumbprint(jwk: JsonWebKey) {
  const canon = JSON.stringify({ crv: jwk.crv, kty: jwk.kty, x: jwk.x, y: jwk.y });
  const h = await crypto.subtle.digest("SHA-256", enc.encode(canon));
  return [...new Uint8Array(h)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

async function wrapKey(pin: string, salt: Uint8Array, iterations: number) {
  const base = await crypto.subtle.importKey("raw", enc.encode(pin), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

export async function createSigningKey(pin: string) {
  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const pub = await crypto.subtle.exportKey("jwk", pair.publicKey);
  const priv = await crypto.subtle.exportKey("jwk", pair.privateKey);
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12)), iterations = 600_000;
  const k = await wrapKey(pin, salt, iterations);
  const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, k, enc.encode(JSON.stringify(priv)));
  const publicJwk = { kty: pub.kty!, crv: pub.crv!, x: pub.x!, y: pub.y! };
  const encrypted: EncryptedKey = { v: 1, kdf: "PBKDF2-SHA256", iterations, salt: b64(salt), iv: b64(iv), data: b64(data) };
  return { publicJwk, fingerprint: await jwkThumbprint(publicJwk), encrypted };
}

/** Déchiffre la clé avec le code et signe le texte ; renvoie la signature (r||s, base64url). */
export async function signWithPin(encrypted: EncryptedKey, pin: string, payload: string) {
  let priv: JsonWebKey;
  try {
    const k = await wrapKey(pin, unb64(encrypted.salt), encrypted.iterations);
    priv = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(encrypted.iv) as BufferSource }, k, unb64(encrypted.data) as BufferSource)));
  } catch { throw new Error("Code de signature incorrect"); }
  const key = await crypto.subtle.importKey("jwk", priv, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  return b64url(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, enc.encode(payload)));
}
