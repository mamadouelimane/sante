/**
 * Format des sauvegardes Gravity Santé (.gsbk), ouvert et documenté :
 *   « GSBK1 » (5 octets) · sel (16) · IV (12) · données chiffrées AES-256-GCM (étiquette de 16 octets à la fin)
 * Clé : PBKDF2-SHA-256, 600 000 itérations, à partir de la phrase secrète.
 * Données en clair : JSON compressé gzip { format, clinic, created_at, manifest, sha256, tables }.
 * sha256 = empreinte de JSON.stringify(tables). Le script scripts/dechiffrer-sauvegarde.mjs les relit sans l'application.
 */
export const MAGIC = "GSBK1";
export const ITERATIONS = 600_000;
export const BACKUP_TABLES = ["clinics", "departments", "profiles", "services", "packages", "package_services", "lab_tests", "payers",
  "wards", "beds", "theatres", "drugs", "imaging_exams", "counters", "patients", "appointments", "opd_visits", "opd_notes", "vitals", "nursing_notes",
  "diagnoses", "lab_orders", "lab_order_items", "lab_results", "imaging_orders", "admissions", "er_visits", "pregnancies", "anc_visits", "deliveries",
  "newborns", "surgeries", "prescriptions", "prescription_items", "med_admins", "stock_lots", "stock_moves", "invoices", "invoice_items", "payments",
  "payment_requests", "cash_sessions", "claim_batches", "dhis2_mappings", "patient_merges", "duplicate_dismissals", "backup_runs",
  "maintenance_contracts", "equipment", "equipment_status_log", "maintenance_plans", "spare_parts", "work_orders", "work_order_parts", "access_log", "audit_log"] as const;

export type Payload = { format: string; clinic: { id: string; name: string }; created_at: string; manifest: Record<string, number>; sha256: string; tables: Record<string, Record<string, unknown>[]> };

const enc = new TextEncoder();
export async function sha256Hex(s: string) {
  const h = await crypto.subtle.digest("SHA-256", enc.encode(s));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function key(pass: string, salt: Uint8Array) {
  const base = await crypto.subtle.importKey("raw", enc.encode(pass), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations: ITERATIONS }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
async function pipe(data: Uint8Array, stream: CompressionStream | DecompressionStream) {
  return new Uint8Array(await new Response(new Blob([data as BlobPart]).stream().pipeThrough(stream)).arrayBuffer());
}
export async function encryptBackup(payload: Payload, pass: string) {
  const gz = await pipe(enc.encode(JSON.stringify(payload)), new CompressionStream("gzip"));
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await key(pass, salt), gz));
  const out = new Uint8Array(5 + 16 + 12 + ct.length);
  out.set(enc.encode(MAGIC), 0); out.set(salt, 5); out.set(iv, 21); out.set(ct, 33);
  return out;
}
export async function decryptBackup(file: Uint8Array, pass: string): Promise<Payload> {
  if (new TextDecoder().decode(file.slice(0, 5)) !== MAGIC) throw new Error("Ce fichier n'est pas une sauvegarde Gravity Santé.");
  let gz: Uint8Array;
  try {
    gz = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: file.slice(21, 33) }, await key(pass, file.slice(5, 21)), file.slice(33)));
  } catch { throw new Error("Phrase secrète incorrecte ou fichier altéré."); }
  return JSON.parse(new TextDecoder().decode(await pipe(gz, new DecompressionStream("gzip"))));
}

/** Liens à vérifier : la table enfant et la colonne qui pointe vers la table parente. */
export const LINKS: [string, string, string][] = [
  ["opd_visits", "patient_id", "patients"], ["admissions", "patient_id", "patients"], ["invoices", "patient_id", "patients"],
  ["lab_orders", "patient_id", "patients"], ["imaging_orders", "patient_id", "patients"], ["prescriptions", "patient_id", "patients"],
  ["diagnoses", "patient_id", "patients"], ["er_visits", "patient_id", "patients"], ["pregnancies", "patient_id", "patients"],
  ["invoice_items", "invoice_id", "invoices"], ["payments", "invoice_id", "invoices"], ["lab_order_items", "order_id", "lab_orders"],
  ["prescription_items", "prescription_id", "prescriptions"], ["beds", "ward_id", "wards"], ["stock_lots", "drug_id", "drugs"],
  ["work_orders", "equipment_id", "equipment"], ["maintenance_plans", "equipment_id", "equipment"],
];
