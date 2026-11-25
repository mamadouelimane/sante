"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";
import { ACUITY, SCALES } from "@/lib/care-safety";

const CARE = ["admin", "medecin", "infirmier"] as const;
const enc = encodeURIComponent;
const int = (v: FormDataEntryValue | null) => { const s = String(v ?? "").trim(); return s ? Math.round(Number(s.replace(",", "."))) : null; };
const when = (v: FormDataEntryValue | null) => { const s = String(v ?? "").trim(); return s ? new Date(`${s}:00Z`).toISOString() : null; };
const clean = (m: string) => (m.includes("violates check") ? "Valeur hors limites ou texte trop court : vérifiez la saisie." : m.includes("duplicate key") ? "Déjà enregistré aujourd'hui." : m);
function back(path: string, error: { message: string } | null, ok: string): never {
  revalidatePath(path.split("?")[0]);
  redirect(`${path}${path.includes("?") ? "&" : "?"}${error ? `erreur=${enc(clean(error.message))}` : `ok=${ok}`}`);
}
const page = (adm: string) => `/admissions/${adm}/securite`;

export async function acknowledgeAlert(alert: string, f: FormData) {
  await requireRole([...CARE]);
  const { error } = await (await createClient()).rpc("alert_acknowledge", { p_alert: alert });
  back(String(f.get("back") ?? "/soins/alertes"), error, "prise");
}
export async function reviewAlert(alert: string, f: FormData) {
  await requireRole(["admin", "medecin"]);
  const { error } = await (await createClient()).rpc("alert_review", { p_alert: alert, p_outcome: str(f.get("outcome")), p_plan: str(f.get("plan")) ?? "" });
  back(String(f.get("back") ?? "/soins/alertes"), error, "revue");
}
export async function saveAssessment(adm: string, kind: string, f: FormData) {
  await requireRole([...CARE]);
  const scale = SCALES[kind];
  const items: Record<string, number> = {};
  for (const it of scale.items) { const v = int(f.get(it.key)); if (v === null) redirect(`${page(adm)}?erreur=${enc(`Renseignez « ${it.label} ».`)}#${kind}`); items[it.key] = v!; }
  const { error } = await (await createClient()).rpc("save_assessment", { p_admission: adm, p_kind: kind, p_items: items });
  back(page(adm), error, "evaluation");
}
export async function addFluid(adm: string, f: FormData) {
  const staff = await requireRole([...CARE]);
  const kind = str(f.get("kind")) ?? "";
  const { error } = await (await createClient()).from("fluid_entries").insert({ clinic_id: staff.clinic_id, admission_id: adm, at: when(f.get("at")) ?? new Date().toISOString(),
    direction: ["perfusion", "boisson", "alimentation", "transfusion"].includes(kind) ? "entree" : "sortie", kind, volume_ml: int(f.get("volume")), note: str(f.get("note")), recorded_by: staff.id });
  back(page(adm), error, "bilan");
}
export async function addDevice(adm: string, f: FormData) {
  const staff = await requireRole([...CARE]);
  const { error } = await (await createClient()).from("invasive_devices").insert({ clinic_id: staff.clinic_id, admission_id: adm, kind: str(f.get("kind")) ?? "", site: str(f.get("site")),
    inserted_at: when(f.get("inserted_at")) ?? new Date().toISOString(), inserted_by: staff.id });
  back(page(adm), error, "dispositif");
}
export async function checkDevice(adm: string, device: string, f: FormData) {
  await requireRole([...CARE]);
  const { error } = await (await createClient()).rpc("device_check", { p_device: device, p_needed: f.get("needed") === "1", p_site: f.get("site_ok") === "1", p_dressing: f.get("dressing_ok") === "1", p_note: str(f.get("note")) ?? "" });
  back(page(adm), error, "controle");
}
export async function removeDevice(adm: string, device: string, f: FormData) {
  const staff = await requireRole([...CARE]);
  const reason = str(f.get("reason"));
  if (!reason) redirect(`${page(adm)}?erreur=${enc("Indiquez le motif du retrait.")}`);
  const { error } = await (await createClient()).from("invasive_devices").update({ removed_at: new Date().toISOString(), removed_reason: reason, removed_by: staff.id }).eq("id", device).is("removed_at", null);
  back(page(adm), error, "retrait");
}
export async function sendSbar(adm: string, f: FormData) {
  const staff = await requireRole([...CARE]);
  const { error } = await (await createClient()).from("sbar_calls").insert({ clinic_id: staff.clinic_id, admission_id: adm, to_user: str(f.get("to_user")), urgency: str(f.get("urgency")) ?? "normale",
    situation: str(f.get("situation")) ?? "", background: str(f.get("background")) ?? "", assessment: str(f.get("assessment")) ?? "", recommendation: str(f.get("recommendation")) ?? "", created_by: staff.id });
  back(page(adm), error, "sbar");
}
export async function answerSbar(adm: string, call: string, f: FormData) {
  const staff = await requireRole(["admin", "medecin"]);
  const answer = str(f.get("answer"));
  if (!answer) redirect(`${page(adm)}?erreur=${enc("Notez la conduite à tenir.")}`);
  const { error } = await (await createClient()).from("sbar_calls").update({ answered_at: new Date().toISOString(), answered_by: staff.id, answer }).eq("id", call).is("answered_at", null);
  back(page(adm), error, "reponse");
}
export async function saveAcuity(adm: string, f: FormData) {
  const staff = await requireRole([...CARE]);
  const row: Record<string, unknown> = { clinic_id: staff.clinic_id, admission_id: adm, scored_on: new Date().toISOString().slice(0, 10), scored_by: staff.id };
  for (const a of ACUITY) row[a.key] = int(f.get(a.key)) ?? 1;
  const { error } = await (await createClient()).from("acuity_scores").upsert(row, { onConflict: "admission_id,scored_on" });
  back(page(adm), error, "charge");
}
export async function declareCareEvent(adm: string, patient: string, f: FormData) {
  await requireRole([...CARE]);
  const supabase = await createClient();
  const { data: a } = await supabase.from("admissions").select("ward:wards(name, department_id)").eq("id", adm).single();
  const w = a?.ward as unknown as { name: string; department_id: string | null } | null;
  const { error } = await supabase.rpc("declare_incident", { p_category: str(f.get("category")) ?? "soins", p_severity: int(f.get("severity")) ?? 2, p_occurred: new Date().toISOString(),
    p_department: w?.department_id ?? null, p_patient: patient, p_location: w?.name ?? "", p_description: str(f.get("description")) ?? "", p_actions: str(f.get("actions")) ?? "",
    p_anonymous: false, p_site: "", p_germ: "", p_bmr: null });
  back(page(adm), error, "evenement");
}
