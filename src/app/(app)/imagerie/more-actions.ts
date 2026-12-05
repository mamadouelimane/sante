"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";
import { REJECT_REASON, parseSequences } from "@/lib/imaging-more";

const msg = (s: string) => encodeURIComponent(s);
const num = (v: FormDataEntryValue | null) => { const n = Number(String(v ?? "").replace(",", ".").trim()); return String(v ?? "").trim() !== "" && Number.isFinite(n) ? n : null; };
const go = (path: string, error?: { message: string } | null, ok?: string): never => {
  if (error) redirect(`${path}${path.includes("?") ? "&" : "?"}erreur=${msg(error.message)}`);
  revalidatePath(path.split("?")[0]);
  redirect(`${path}${path.includes("?") ? "&" : "?"}ok=${ok ?? "1"}`);
};

/** Radiographie : clichés réalisés, rejetés et paramètres d'exposition. */
export async function saveAcquisition(id: string, f: FormData) {
  await requireRole(["admin", "imagerie", "medecin"]);
  const supabase = await createClient();
  const reasons = f.getAll("reasons").map(String).filter((r) => r in REJECT_REASON);
  const images = num(f.get("images_count")), rejected = num(f.get("rejected_count")) ?? 0;
  if (!images) go(`/imagerie/${id}`, { message: "Indiquez le nombre de clichés réalisés (rejetés compris)." });
  if (rejected > 0 && reasons.length === 0) go(`/imagerie/${id}`, { message: "Indiquez le motif des clichés rejetés." });
  const { error } = await supabase.from("xray_acquisitions").upsert({ order_id: id, images_count: images, rejected_count: rejected, reject_reasons: rejected > 0 ? reasons : [], kv: num(f.get("kv")), mas: num(f.get("mas")) });
  go(`/imagerie/${id}`, error, "cliches");
}

export async function applyProtocol(id: string, f: FormData) {
  await requireRole(["admin", "medecin"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("apply_imaging_protocol", { p_order: id, p_protocol: String(f.get("protocol_id") ?? "") });
  go(`/imagerie/${id}`, error, "protocole");
}

/** Registre des implants du patient (repris à chaque IRM). */
export async function addImplant(back: string, patientId: string, f: FormData) {
  await requireRole(["admin", "imagerie", "medecin", "infirmier"]);
  const supabase = await createClient();
  if (f.get("mr_status") === "mr_conditionnel" && !str(f.get("conditions"))) go(back, { message: "Implant « IRM sous conditions » : recopiez les conditions de la notice (champ, DAS, mode IRM)." });
  const { error } = await supabase.from("patient_implants").insert({
    patient_id: patientId, kind: String(f.get("kind") ?? ""), label: str(f.get("label")) ?? "", mr_status: String(f.get("mr_status") ?? ""),
    conditions: str(f.get("conditions")), implanted_on: str(f.get("implanted_on")), card_seen: f.get("card_seen") === "1",
  });
  go(back, error, "implant");
}

export async function removeImplant(back: string, implantId: string) {
  await requireRole(["admin", "imagerie", "medecin"]);
  const supabase = await createClient();
  const { error } = await supabase.from("patient_implants").update({ active: false }).eq("id", implantId);
  go(back, error, "implant_retire");
}

export async function saveImagingProtocol(f: FormData) {
  await requireRole(["admin", "medecin"]);
  const supabase = await createClient();
  const sequences = parseSequences(String(f.get("sequences") ?? ""));
  if (!sequences.length) go("/imagerie/protocoles", { message: "Indiquez au moins une séquence (une par ligne)." });
  const { error } = await supabase.from("imaging_protocols").insert({
    modality: String(f.get("modality") ?? ""), name: str(f.get("name")) ?? "", region: str(f.get("region")), indication: str(f.get("indication")),
    field: str(f.get("field")), sequences, contrast: String(f.get("contrast") ?? "aucun"), notes: str(f.get("notes")),
  });
  go("/imagerie/protocoles", error, "protocole");
}

export async function toggleImagingProtocol(pid: string, active: boolean) {
  await requireRole(["admin", "medecin"]);
  const supabase = await createClient();
  const { error } = await supabase.from("imaging_protocols").update({ active }).eq("id", pid);
  go("/imagerie/protocoles", error, active ? "active" : "retire");
}

export async function saveReportTemplate(f: FormData) {
  await requireRole(["admin", "medecin"]);
  const supabase = await createClient();
  const { error } = await supabase.from("imaging_report_templates").insert({
    modality: String(f.get("modality") ?? ""), name: str(f.get("name")) ?? "", technique: str(f.get("technique")),
    findings: str(f.get("findings")) ?? "", conclusion: str(f.get("conclusion")) ?? "",
  });
  go("/imagerie/protocoles?vue=modeles", error, "modele");
}

export async function toggleReportTemplate(tid: string, active: boolean) {
  await requireRole(["admin", "medecin"]);
  const supabase = await createClient();
  const { error } = await supabase.from("imaging_report_templates").update({ active }).eq("id", tid);
  go("/imagerie/protocoles?vue=modeles", error, active ? "active" : "retire");
}

/** Relevé quotidien de l'aimant d'IRM. */
export async function logMagnet(f: FormData) {
  await requireRole(["admin", "imagerie", "medecin"]);
  const supabase = await createClient();
  const helium = num(f.get("helium_pct"));
  if (helium == null) go("/imagerie/irm", { message: "Indiquez le niveau d'hélium affiché par la console." });
  const { error } = await supabase.from("mri_magnet_logs").insert({
    device_id: String(f.get("device_id") ?? ""), helium_pct: helium, cold_head_ok: f.get("cold_head_ok") === "1",
    room_temp: num(f.get("room_temp")), humidity_pct: num(f.get("humidity_pct")), quench_button_checked: f.get("quench") === "1", note: str(f.get("note")),
  });
  go("/imagerie/irm", error, "releve");
}

/** Seuils de l'établissement (vides par défaut : aucun seuil n'est imposé). */
export async function saveImagingSettings(back: string, f: FormData) {
  const staff = await requireRole(["admin"]);
  const supabase = await createClient();
  const row: Record<string, unknown> = { clinic_id: staff.clinic_id, updated_at: new Date().toISOString() };
  if (f.has("reject_target_pct")) row.reject_target_pct = num(f.get("reject_target_pct"));
  if (f.has("helium_alert_pct")) row.helium_alert_pct = num(f.get("helium_alert_pct"));
  const { error } = await supabase.from("imaging_settings").upsert(row);
  go(back, error, "seuil");
}
