/**
 * Clés des sauvegardes automatiques (navigateur uniquement). La clé privée RSA-OAEP 4096 bits est générée sur le poste
 * de l'administrateur, chiffrée par sa phrase secrète (PBKDF2 600 000 itérations + AES-256-GCM) et téléchargée :
 * elle ne quitte jamais l'établissement. Seule la clé publique est envoyée au serveur.
 */
import type { Payload } from "@/lib/backup-format";

const enc = new TextEncoder();
const b64 = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b instanceof Uint8Array ? b : new Uint8Array(b))));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");

async function passKey(pass: string, salt: Uint8Array) {
  const base = await crypto.subtle.importKey("raw", enc.encode(pass), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations: 600_000 }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

export async function generateBackupKeys(pass: string, clinic: { id: string; name: string }) {
  const pair = await crypto.subtle.generateKey({ name: "RSA-OAEP", modulusLength: 4096, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["encrypt", "decrypt"]);
  const jwk = await crypto.subtle.exportKey("jwk", pair.publicKey);
  const pub = { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: "RSA-OAEP-256" };
  const fingerprint = hex(await crypto.subtle.digest("SHA-256", enc.encode(`${pub.n}.${pub.e}`))).slice(0, 32);
  const pkcs8 = await crypto.subtle.exportKey("pkcs8", pair.privateKey);
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await passKey(pass, salt), pkcs8);
  const file = JSON.stringify({ format: "gravity-sante-cle-sauvegarde/1", etablissement: clinic, empreinte: fingerprint, cree_le: new Date().toISOString(), sel: b64(salt), iv: b64(iv), cle_privee_chiffree: b64(ct) }, null, 2);
  return { pub, fingerprint, file };
}

export async function decryptArchive(archive: Uint8Array, keyFile: string, pass: string): Promise<Payload> {
  if (new TextDecoder().decode(archive.slice(0, 5)) !== "GSBK2") throw new Error("Ce fichier n'est pas une sauvegarde automatique Gravity Santé.");
  let k: { sel: string; iv: string; cle_privee_chiffree: string };
  try { k = JSON.parse(keyFile); } catch { throw new Error("Fichier de clé illisible."); }
  let pkcs8: ArrayBuffer;
  try { pkcs8 = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(k.iv) }, await passKey(pass, unb64(k.sel)), unb64(k.cle_privee_chiffree)); }
  catch { throw new Error("Phrase secrète incorrecte pour ce fichier de clé."); }
  const priv = await crypto.subtle.importKey("pkcs8", pkcs8, { name: "RSA-OAEP", hash: "SHA-256" }, false, ["decrypt"]);
  const len = (archive[5] << 8) | archive[6];
  let aes: ArrayBuffer;
  try { aes = await crypto.subtle.decrypt({ name: "RSA-OAEP" }, priv, archive.slice(7, 7 + len)); }
  catch { throw new Error("Cette archive a été chiffrée avec une autre clé que celle-ci."); }
  const iv = archive.slice(7 + len, 19 + len), ct = archive.slice(19 + len);
  const key = await crypto.subtle.importKey("raw", aes, "AES-GCM", false, ["decrypt"]);
  let gz: ArrayBuffer;
  try { gz = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ct); } catch { throw new Error("Archive altérée (contrôle d'authenticité en échec)."); }
  const raw = await new Response(new Blob([gz]).stream().pipeThrough(new DecompressionStream("gzip"))).text();
  return JSON.parse(raw);
}
