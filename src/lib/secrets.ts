import crypto from "node:crypto";

// Chiffrement au repos des secrets que l'établissement saisit dans l'application (clés des opérateurs de paiement).
// Clé maîtresse : GRAVITY_SECRETS_KEY (variable d'environnement du serveur, jamais en base).
// Format : « enc:v1: » + base64(iv[12] | texte chiffré | étiquette[16]), AES-256-GCM.

const PREFIX = "enc:v1:";
function key() {
  const k = process.env.GRAVITY_SECRETS_KEY;
  return k ? crypto.createHash("sha256").update(k).digest() : null;
}
export const secretsKeyConfigured = () => !!process.env.GRAVITY_SECRETS_KEY;
export const isSealed = (v: string | null | undefined) => !!v && v.startsWith(PREFIX);

export function seal(v: string | null): string | null {
  if (!v) return v;
  if (isSealed(v)) return v;
  const k = key();
  if (!k) return v; // sans clé maîtresse : conservé tel quel, signalé à l'écran
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", k, iv);
  const ct = Buffer.concat([c.update(v, "utf8"), c.final()]);
  return PREFIX + Buffer.concat([iv, ct, c.getAuthTag()]).toString("base64");
}

export function unseal(v: string | null | undefined): string | null {
  if (!v) return v ?? null;
  if (!isSealed(v)) return v;
  const k = key();
  if (!k) throw new Error("Secret chiffré mais GRAVITY_SECRETS_KEY absente du serveur");
  const b = Buffer.from(v.slice(PREFIX.length), "base64");
  const d = crypto.createDecipheriv("aes-256-gcm", k, b.subarray(0, 12));
  d.setAuthTag(b.subarray(b.length - 16));
  return Buffer.concat([d.update(b.subarray(12, b.length - 16)), d.final()]).toString("utf8");
}
