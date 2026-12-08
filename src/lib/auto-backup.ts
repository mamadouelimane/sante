import { createCipheriv, createHash, createPublicKey, constants, publicEncrypt, randomBytes, randomUUID } from "node:crypto";
import { gzipSync } from "node:zlib";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Sauvegarde automatique chiffrée (format GSBK2) — exécutée par le serveur chaque nuit.
 *   « GSBK2 » · longueur de la clé enveloppée (2 octets) · clé AES enveloppée en RSA-OAEP-SHA256 (clé publique de l'établissement)
 *   · IV (12) · données AES-256-GCM (étiquette de 16 octets à la fin). Données = JSON gzip, même contenu que GSBK1.
 * Le serveur ne garde jamais la clé AES : seul l'établissement (clé privée + phrase secrète) peut relire l'archive.
 */
export const BUCKET = "sauvegardes";
const KEEP_DAYS = 14;

export async function runAutoBackup(admin: SupabaseClient, clinicId: string, deadline = Date.now() + 50_000) {
  const { data: c } = await admin.from("clinics").select("id, name, backup_public_key, backup_key_fingerprint").eq("id", clinicId).maybeSingle();
  if (!c?.backup_public_key) return { ok: false, raison: "aucune clé publique" };
  const { data: list, error } = await admin.rpc("backup_tables_for", { p_clinic: clinicId });
  if (error) return { ok: false, raison: error.message };
  if (!Array.isArray(list) || !list.some((entry) => entry.name === "clinics" && Number(entry.rows) === 1)) {
    return { ok: false, raison: "Inventaire de sauvegarde incomplet" };
  }
  const tables: Record<string, Record<string, unknown>[]> = {};
  for (const { name, rows } of (list ?? []) as { name: string; rows: number }[]) {
    if (Date.now() > deadline) return { ok: false, raison: "temps dépassé" };
    const expected = Number(rows);
    if (!Number.isSafeInteger(expected) || expected < 0) return { ok: false, raison: `${name} : volume attendu invalide` };
    if (!expected) { tables[name] = []; continue; }
    const acc: Record<string, unknown>[] = [];
    for (let off = 0; ; off += 5000) {
      if (Date.now() > deadline) return { ok: false, raison: "Temps de sauvegarde dépassé" };
      const { data, error: e } = await admin.rpc("backup_table_for", { p_clinic: clinicId, p_table: name, p_offset: off, p_limit: 5000 });
      if (e) return { ok: false, raison: `${name} : ${e.message}` };
      if (!Array.isArray(data)) return { ok: false, raison: `${name} : lecture incomplète` };
      const page = data as Record<string, unknown>[];
      acc.push(...page);
      if (page.length < 5000) break;
    }
    if (acc.length !== expected) return { ok: false, raison: `${name} : nombre de lignes différent de l’inventaire, relance nécessaire` };
    tables[name] = acc;
  }
  if (Date.now() > deadline) return { ok: false, raison: "Temps de sauvegarde dépassé" };
  const created_at = new Date().toISOString();
  const manifest = Object.fromEntries(Object.entries(tables).map(([k, v]) => [k, v.length]));
  const sha256 = createHash("sha256").update(JSON.stringify(tables)).digest("hex");
  const plain = gzipSync(Buffer.from(JSON.stringify({ format: "gravity-sante-sauvegarde/2", clinic: { id: c.id, name: c.name }, created_at, manifest, sha256, tables })));
  const key = randomBytes(32), iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ct = Buffer.concat([cipher.update(plain), cipher.final(), cipher.getAuthTag()]);
  const pub = createPublicKey({ key: c.backup_public_key, format: "jwk" });
  const wrapped = publicEncrypt({ key: pub, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha256" }, key);
  const len = Buffer.alloc(2); len.writeUInt16BE(wrapped.length);
  const file = Buffer.concat([Buffer.from("GSBK2"), len, wrapped, iv, ct]);
  const fileSha = createHash("sha256").update(file).digest("hex");
  const total = Object.values(manifest).reduce((s, n) => s + n, 0);
  // stockage séparé de la base (hébergement en ligne) ; à défaut, dans la base (serveur local, qui a sa propre sauvegarde disque)
  const path = `${clinicId}/${created_at.slice(0, 19).replace(/[:T]/g, "-")}-${randomUUID()}.gsbk2`;
  let storage: "stockage" | "base" = "stockage";
  try {
    await admin.storage.createBucket(BUCKET, { public: false }).catch(() => null);
    const { error: up } = await admin.storage.from(BUCKET).upload(path, file, { contentType: "application/octet-stream", upsert: false });
    if (up) throw up;
  } catch { storage = "base"; }
  const { error: ins } = await admin.from("backup_archives").insert({
    clinic_id: clinicId, storage, path: storage === "stockage" ? path : null, data: storage === "base" ? `\\x${file.toString("hex")}` : null,
    size_bytes: file.length, sha256: fileSha, total_rows: total, key_fingerprint: c.backup_key_fingerprint,
  });
  if (ins) {
    if (storage === "stockage") await admin.storage.from(BUCKET).remove([path]).catch(() => null);
    return { ok: false, raison: ins.message };
  }
  await admin.from("backup_runs").insert({ clinic_id: clinicId, kind: "sauvegarde", ok: true, total_rows: Math.min(total, 2147483647), manifest: Object.fromEntries(Object.entries(manifest).slice(0, 400)),
    sha256: fileSha, size_bytes: file.length, backup_created_at: created_at, note: `Sauvegarde automatique chiffrée avec la clé de l'établissement (${storage === "stockage" ? "stockage séparé" : "base"})` });
  // Un repli en base ne remplace pas les archives conservées hors de la base.
  if (storage === "base") return { ok: true, taille: file.length, enregistrements: total, storage };
  // rotation
  const limit = new Date(Date.now() - KEEP_DAYS * 86400e3).toISOString();
  const { data: old } = await admin.from("backup_archives").select("id, storage, path").eq("clinic_id", clinicId).lt("created_at", limit);
  for (const o of old ?? []) {
    if (o.storage === "stockage" && o.path) {
      const removed = await admin.storage.from(BUCKET).remove([o.path]).catch(() => null);
      if (!removed || removed.error) continue;
    }
    await admin.from("backup_archives").delete().eq("id", o.id);
  }
  return { ok: true, taille: file.length, enregistrements: total, storage };
}
