"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";

const msg = (s: string) => encodeURIComponent(s);
const intOrNull = (v: FormDataEntryValue | null) => { const s = String(v ?? "").trim(); return s === "" ? null : Number(s); };
const go = (path: string, error: { message: string } | null, ok: string): never => {
  if (error) redirect(`${path}${path.includes("?") ? "&" : "?"}erreur=${msg(error.message)}`);
  revalidatePath(path.split("?")[0]); redirect(`${path}${path.includes("?") ? "&" : "?"}ok=${ok}`);
};

export async function saveProtectionSettings(f: FormData) {
  const staff = await requireRole(["admin"]);
  const row = { clinic_id: staff.clinic_id, inactive_years: intOrNull(f.get("inactive_years")), record_retention_years: intOrNull(f.get("record_retention_years")),
    backup_max_age_hours: intOrNull(f.get("backup_max_age_hours")), account_inactive_days: intOrNull(f.get("account_inactive_days")), review_months: intOrNull(f.get("review_months")), updated_at: new Date().toISOString() };
  const { error } = await (await createClient()).from("data_protection_settings").upsert(row);
  go("/protection-donnees", error && { message: "Valeur hors des limites : années de 1 à 50 (conservation jusqu'à 100), heures de 1 à 720, jours de 7 à 730, mois de 1 à 24." }, "reglages");
}

// ---------------- dossiers patients
const D = "/archives/dossiers-patients";
export async function runArchiving() {
  await requireRole(["admin", "archives"]);
  const { data, error } = await (await createClient()).rpc("archive_inactive_records", { p_clinic: null });
  go(D, error, `archivage&n=${data ?? 0}`);
}
export async function recordAction(patientId: string, action: string, back: string, f: FormData) {
  await requireRole(["admin", "archives"]);
  const { error } = await (await createClient()).rpc("patient_record_action", { p_patient: patientId, p_action: action, p_note: str(f.get("note")), p_years: intOrNull(f.get("years")) });
  go(back, error, action);
}
export async function archiveByFile(f: FormData) {
  await requireRole(["admin", "archives"]);
  const supabase = await createClient();
  const { data: p } = await supabase.from("patients").select("id").eq("file_number", str(f.get("file_number")) ?? "").maybeSingle();
  if (!p) go(D, { message: "Dossier patient introuvable : vérifiez le numéro." }, "");
  const { error } = await supabase.rpc("patient_record_action", { p_patient: p!.id, p_action: "archive", p_note: str(f.get("note")), p_years: null });
  go(D, error, "archive");
}

// ---------------- copies de sauvegarde
const B = "/parametres/sauvegardes/copies";
export async function addBackupCopy(f: FormData) {
  await requireRole(["admin"]);
  const sha = String(f.get("backup") ?? "").split("|");
  const { error } = await (await createClient()).from("backup_copies").insert({ backup_sha256: sha[0], backup_date: sha[1], medium: String(f.get("medium") ?? ""), location: str(f.get("location")) ?? "",
    offsite: f.get("offsite") === "1", offline: f.get("offline") === "1", verified: f.get("verified") === "1", verified_at: f.get("verified") === "1" ? new Date().toISOString() : null, note: str(f.get("note")) });
  go(B, error && { message: error.message.includes("location") ? "Indiquez où se trouve la copie." : error.message }, "copie");
}
export async function verifyBackupCopy(id: string) {
  await requireRole(["admin"]);
  const { error } = await (await createClient()).from("backup_copies").update({ verified: true, verified_at: new Date().toISOString() }).eq("id", id);
  go(B, error, "verifiee");
}

// ---------------- revue des habilitations
const H = "/securite/habilitations";
export async function openReview() {
  await requireRole(["admin"]);
  const { error } = await (await createClient()).rpc("open_access_review");
  go(H, error, "ouverte");
}
export async function decideReview(review: string, profile: string, decision: string, f: FormData) {
  await requireRole(["admin"]);
  const { error } = await (await createClient()).rpc("decide_access_review", { p_review: review, p_profile: profile, p_decision: decision, p_note: str(f.get("note")) });
  go(H, error, "decision");
}
export async function closeReview(review: string, f: FormData) {
  await requireRole(["admin"]);
  const { error } = await (await createClient()).rpc("close_access_review", { p_review: review, p_note: str(f.get("note")) });
  go(H, error, "close");
}

// ---------------- registre des clés
const K = "/securite/cles";
export async function addKey(f: FormData) {
  await requireRole(["admin"]);
  const { error } = await (await createClient()).from("security_keys").insert({ name: str(f.get("name")) ?? "", purpose: str(f.get("purpose")) ?? "", location: str(f.get("location")) ?? "",
    custodians: str(f.get("custodians")) ?? "", created_on: str(f.get("created_on")), rotated_on: str(f.get("rotated_on")) ?? str(f.get("created_on")), rotation_months: intOrNull(f.get("rotation_months")) });
  go(K, error && { message: error.message.includes("security_keys_no_secret") ? "Ne saisissez jamais la clé elle-même ni un mot de passe : décrivez seulement où elle est rangée et qui la détient." : error.message }, "cle");
}
export async function rotateKey(id: string) {
  await requireRole(["admin"]);
  const { error } = await (await createClient()).from("security_keys").update({ rotated_on: new Date().toISOString().slice(0, 10) }).eq("id", id);
  go(K, error, "rotation");
}
