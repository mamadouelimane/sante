"use server";
import { createHash } from "node:crypto";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getStaff, requireRole } from "@/lib/session";
import { str } from "@/lib/format";
import { ARCHIVE_FILE_MAX, ARCHIVISTS } from "@/lib/archives";

const msg = (s: string) => encodeURIComponent(s);
const go = (path: string, error: { message: string } | null, ok: string): never => redirect(`${path}${path.includes("?") ? "&" : "?"}${error ? `erreur=${msg(error.message)}` : `ok=${ok}`}`);
const date = (v: FormDataEntryValue | null) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v ?? "")) ? String(v) : null);
const MIME = ["application/pdf", "image/jpeg", "image/png", "image/tiff", "image/webp"];

export async function saveUnit(id: string | null, f: FormData) {
  await getStaff();
  const supabase = await createClient();
  let patient: string | null = null;
  const pf = str(f.get("patient_file"));
  if (pf) {
    const { data: p } = await supabase.from("patients").select("id").eq("file_number", pf.toUpperCase()).maybeSingle();
    if (!p) go(id ? `/archives/unites/${id}` : "/archives/unites/nouvelle", { message: `Aucun patient avec le dossier ${pf}.` }, "");
    patient = p!.id;
  }
  const { data, error } = await supabase.rpc("archive_unit_save", {
    p_id: id, p_series: str(f.get("series_id")), p_title: str(f.get("title")) ?? "", p_description: str(f.get("description")) ?? "", p_department: str(f.get("department_id")),
    p_patient: patient, p_medium: String(f.get("medium") ?? "papier"), p_from: date(f.get("date_from")), p_to: date(f.get("date_to")), p_closed: date(f.get("closed_on")),
    p_location: str(f.get("location_id")), p_box: str(f.get("box")) ?? "",
  });
  if (error) go(id ? `/archives/unites/${id}` : "/archives/unites/nouvelle", error, "");
  redirect(`/archives/unites/${data}?ok=${id ? "enregistree" : "creee"}`);
}
export async function uploadScan(unit: string, f: FormData) {
  await getStaff();
  const file = f.get("file");
  if (!(file instanceof File) || !file.size) go(`/archives/unites/${unit}`, { message: "Choisissez un fichier." }, "");
  const fl = file as File;
  if (!MIME.includes(fl.type)) go(`/archives/unites/${unit}`, { message: "Formats acceptés : PDF, JPEG, PNG, TIFF, WebP." }, "");
  if (fl.size > ARCHIVE_FILE_MAX) go(`/archives/unites/${unit}`, { message: "Fichier trop volumineux (4 Mo maximum) : numérisez en 200 dpi, niveaux de gris." }, "");
  const buf = Buffer.from(await fl.arrayBuffer());
  const { error } = await (await createClient()).rpc("archive_add_file", { p_unit: unit, p_name: fl.name.slice(0, 200), p_mime: fl.type, p_size: fl.size,
    p_sha: createHash("sha256").update(buf).digest("hex"), p_content: `\\x${buf.toString("hex")}` });
  go(`/archives/unites/${unit}`, error, "piece");
}
export async function setHold(unit: string, hold: boolean, f: FormData) {
  await getStaff();
  const { error } = await (await createClient()).rpc("archive_set_hold", { p_unit: unit, p_hold: hold, p_reason: str(f.get("reason")) ?? "" });
  go(`/archives/unites/${unit}`, error, hold ? "gel" : "degel");
}
export async function requestLoan(unit: string, f: FormData) {
  await getStaff();
  const { error } = await (await createClient()).rpc("archive_loan_request", { p_unit: unit, p_reason: str(f.get("reason")) ?? "", p_due: date(f.get("due_on")) });
  go(`/archives/unites/${unit}`, error, "demande");
}
export async function loanStep(loan: string, action: string, back: string, f: FormData) {
  await requireRole(ARCHIVISTS);
  const { error } = await (await createClient()).rpc("archive_loan_step", { p_loan: loan, p_action: action, p_note: str(f.get("note")) ?? "" });
  go(back, error, action);
}
export async function proposeTransfer(f: FormData) {
  await getStaff();
  const { data, error } = await (await createClient()).rpc("archive_transfer_propose", { p_units: f.getAll("units").map(String), p_note: str(f.get("note")) ?? "" });
  if (error) go("/archives/versements", error, "");
  redirect(`/archives/versements/${data}?ok=propose`);
}
export async function decideTransfer(id: string, ok: boolean, f: FormData) {
  await requireRole(ARCHIVISTS);
  const { error } = await (await createClient()).rpc("archive_transfer_decide", { p_transfer: id, p_ok: ok, p_location: str(f.get("location_id")), p_note: str(f.get("note")) ?? "" });
  go(`/archives/versements/${id}`, error, ok ? "accepte" : "refuse");
}
export async function deposit(type: string, id: string) {
  await requireRole(ARCHIVISTS);
  const { data, error } = await (await createClient()).rpc("archive_deposit", { p_type: type, p_id: id });
  if (error) go("/archives/electronique", error, "");
  revalidatePath("/archives");
  redirect(`/archives/unites/${data}?ok=depose`);
}
export async function proposeElimination(f: FormData) {
  await requireRole(ARCHIVISTS);
  const { data, error } = await (await createClient()).rpc("archive_elimination_propose", { p_units: f.getAll("units").map(String), p_method: str(f.get("method")) ?? "", p_note: str(f.get("note")) ?? "" });
  if (error) go("/archives/eliminations", error, "");
  redirect(`/archives/eliminations/${data}?ok=propose`);
}
export async function executeElimination(id: string, f: FormData) {
  await requireRole(ARCHIVISTS);
  const { error } = await (await createClient()).rpc("archive_elimination_execute", { p_elim: id, p_method: str(f.get("method")) ?? "" });
  go(`/archives/eliminations/${id}`, error, "executee");
}
export async function seedSeries() {
  await requireRole(ARCHIVISTS);
  const { error } = await (await createClient()).rpc("archive_seed_series");
  go("/archives/referentiel", error, "referentiel");
}
export async function saveSeries(f: FormData) {
  await requireRole(ARCHIVISTS);
  const { error } = await (await createClient()).from("archive_series").insert({ code: (str(f.get("code")) ?? "").toUpperCase(), title: str(f.get("title")), category: String(f.get("category")),
    retention_years: Math.max(0, Number(f.get("retention_years")) || 0), trigger: String(f.get("trigger") ?? "cloture"), final_action: String(f.get("final_action")), legal_basis: str(f.get("legal_basis")) });
  go("/archives/referentiel", error && error.code === "23505" ? { message: "Ce code existe déjà." } : error, "serie");
}
export async function saveLocation(f: FormData) {
  await requireRole(ARCHIVISTS);
  const { error } = await (await createClient()).from("archive_locations").insert({ code: (str(f.get("code")) ?? "").toUpperCase(), label: str(f.get("label")), capacity: Number(f.get("capacity")) || null });
  go("/archives/referentiel", error && error.code === "23505" ? { message: "Ce code d'emplacement existe déjà." } : error, "emplacement");
}
