import { webcrypto, createHash } from "node:crypto";

/** Vérifie une signature ECDSA P-256 / SHA-256 (format r||s, base64url) avec une clé publique JWK. */
export async function verifyEsig(publicJwk: JsonWebKey, payload: string, signature: string) {
  try {
    const key = await webcrypto.subtle.importKey("jwk", { kty: "EC", crv: "P-256", x: publicJwk.x, y: publicJwk.y }, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
    return await webcrypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, key, Buffer.from(signature, "base64url"), new TextEncoder().encode(payload));
  } catch { return false; }
}
export function thumbprint(jwk: JsonWebKey) {
  return createHash("sha256").update(JSON.stringify({ crv: jwk.crv, kty: jwk.kty, x: jwk.x, y: jwk.y })).digest("hex");
}
