#!/usr/bin/env node
// Déchiffre une sauvegarde Gravity Santé (.gsbk) sans l'application.
// Usage : node scripts/dechiffrer-sauvegarde.mjs sauvegarde.gsbk sortie.json
// La phrase secrète est demandée au clavier (ou variable GSBK_PASS).
import { readFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { gunzipSync } from "node:zlib";
import crypto from "node:crypto";

const [, , input, output] = process.argv;
if (!input || !output) { console.error("Usage : node scripts/dechiffrer-sauvegarde.mjs fichier.gsbk sortie.json"); process.exit(1); }
const buf = readFileSync(input);
if (buf.subarray(0, 5).toString() !== "GSBK1") { console.error("Ce fichier n'est pas une sauvegarde Gravity Santé."); process.exit(1); }
const pass = process.env.GSBK_PASS ?? await createInterface({ input: process.stdin, output: process.stdout }).question("Phrase secrète : ");
const key = crypto.pbkdf2Sync(pass, buf.subarray(5, 21), 600000, 32, "sha256");
const ct = buf.subarray(33);
const d = crypto.createDecipheriv("aes-256-gcm", key, buf.subarray(21, 33));
d.setAuthTag(ct.subarray(ct.length - 16));
let plain;
try { plain = Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()]); }
catch { console.error("Phrase secrète incorrecte ou fichier altéré."); process.exit(2); }
const payload = JSON.parse(gunzipSync(plain).toString("utf8"));
const sha = crypto.createHash("sha256").update(JSON.stringify(payload.tables)).digest("hex");
writeFileSync(output, JSON.stringify(payload, null, 1));
console.log(`${payload.clinic.name} — sauvegarde du ${payload.created_at}`);
console.log(`Intégrité : ${sha === payload.sha256 ? "OK" : "ÉCHEC"}`);
for (const [t, n] of Object.entries(payload.manifest)) if (n) console.log(`  ${t.padEnd(22)} ${n}`);
process.exit(sha === payload.sha256 ? 0 : 3);
