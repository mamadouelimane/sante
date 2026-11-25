"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";

const enc = encodeURIComponent;
const B = "/banque-de-sang";

export async function receiveUnit(f: FormData) {
  await requireRole(["admin", "labo"]);
  const g = String(f.get("group") ?? "");
  const supabase = await createClient();
  const { error } = await supabase.rpc("receive_blood_unit", {
    p_number: String(f.get("unit_number") ?? ""), p_product: String(f.get("product") ?? ""), p_abo: g.replace(/[+-]$/, ""), p_rh: g.slice(-1),
    p_volume: f.get("volume") ? Number(f.get("volume")) : null, p_collected: str(f.get("collected_on")), p_expiry: String(f.get("expiry") ?? ""), p_source: String(f.get("source") ?? "CNTS"),
  });
  if (error) redirect(`${B}?erreur=${enc(error.message)}`);
  revalidatePath(B); redirect(`${B}?ok=recue`);
}
export async function discardUnit(id: string, f: FormData) {
  await requireRole(["admin", "labo"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("discard_blood_unit", { p_unit: id, p_reason: String(f.get("reason") ?? "") });
  if (error) redirect(`${B}?erreur=${enc(error.message)}`);
  revalidatePath(B); redirect(`${B}?ok=detruite`);
}
export async function requestBlood(f: FormData) {
  await requireRole(["admin", "medecin"]);
  const patient = String(f.get("patient_id") ?? "");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("request_transfusion", {
    p_justification: str(f.get("hb_justification")) ?? "", p_patient: patient, p_admission: str(f.get("admission_id")), p_product: String(f.get("product") ?? "CGR"), p_qty: Number(f.get("quantity") ?? 1),
    p_urgency: String(f.get("urgency") ?? "programmee"), p_indication: String(f.get("indication") ?? ""), p_hb: f.get("hb") ? Number(String(f.get("hb")).replace(",", ".")) : null,
  });
  if (error) redirect(`${B}/nouvelle?patient=${patient}&erreur=${enc(error.message)}`);
  redirect(`${B}/demande/${data}?ok=demandee`);
}
export async function allocate(id: string, f: FormData) {
  await requireRole(["admin", "labo"]);
  const g = String(f.get("group") ?? "");
  const supabase = await createClient();
  const { error } = await supabase.rpc("allocate_units", { p_request: id, p_abo: g ? g.replace(/[+-]$/, "") : null, p_rh: g ? g.slice(-1) : null, p_units: f.getAll("unit").map(String) });
  if (error) redirect(`${B}/demande/${id}?erreur=${enc(error.message)}`);
  redirect(`${B}/demande/${id}?ok=prete`);
}
export async function deliver(id: string) {
  await requireRole(["admin", "labo"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("deliver_units", { p_request: id });
  if (error) redirect(`${B}/demande/${id}?erreur=${enc(error.message)}`);
  redirect(`${B}/demande/${id}?ok=delivree`);
}
export async function transfusionAction(requestId: string, id: string, action: "debuter" | "terminer", f: FormData) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("transfusion_action", { p_id: id, p_action: action, p_check: f.get("check") === "on", p_vitals: str(f.get("vitals")), p_reaction: f.get("reaction") === "on", p_details: str(f.get("details")) });
  if (error) redirect(`${B}/demande/${requestId}?erreur=${enc(error.message)}`);
  redirect(`${B}/demande/${requestId}?ok=${action}`);
}

// ---------------------------------------------------------------- lot 112 : sécurité transfusionnelle
const back = (id: string, q: string): never => redirect(`${B}/demande/${id}?${q}`);
const dt = (v: FormDataEntryValue | null) => { const s = str(v); return s ? new Date(s.length === 16 ? `${s}:00Z` : s).toISOString() : null; };
export async function recordGroup(requestId: string, patientId: string, f: FormData) {
  await requireRole(["admin", "labo"]);
  const g = String(f.get("group") ?? "");
  const { error } = await (await createClient()).rpc("record_blood_group", { p_patient: patientId, p_abo: g.replace(/[+-]$/, ""), p_rh: g.slice(-1), p_sample_at: dt(f.get("sample_at")), p_sampled_by: str(f.get("sampled_by")) });
  if (error) back(requestId, `erreur=${enc(error.message)}`);
  back(requestId, "ok=groupage");
}
export async function recordRai(requestId: string, f: FormData) {
  await requireRole(["admin", "labo"]);
  const { error } = await (await createClient()).rpc("record_rai", { p_request: requestId, p_result: String(f.get("result") ?? ""), p_at: dt(f.get("at")), p_specificity: str(f.get("specificity")) });
  if (error) back(requestId, `erreur=${enc(error.message)}`);
  back(requestId, "ok=rai");
}
export async function startTransfusion(requestId: string, id: string, f: FormData) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const { error } = await (await createClient()).rpc("transfusion_start", { p_id: id, p_scan: str(f.get("scan")), p_bedside_abo: str(f.get("bedside_abo")), p_second: str(f.get("second")), p_vitals: str(f.get("vitals")) });
  if (error) back(requestId, `erreur=${enc(error.message)}`);
  back(requestId, "ok=debuter");
}
export async function vitals15(requestId: string, id: string, f: FormData) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const { error } = await (await createClient()).rpc("transfusion_vitals15", { p_id: id, p_vitals: str(f.get("vitals")) });
  if (error) back(requestId, `erreur=${enc(error.message)}`);
  back(requestId, "ok=surveillance");
}
export async function finishTransfusion(requestId: string, id: string, f: FormData) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const imp = str(f.get("imputability"));
  const { error } = await (await createClient()).rpc("transfusion_finish", { p_id: id, p_vitals: str(f.get("vitals")), p_reaction: f.get("reaction") === "on",
    p_type: str(f.get("reaction_type")), p_imputability: imp ? Number(imp) : null, p_details: str(f.get("details")) });
  if (error) back(requestId, `erreur=${enc(error.message)}`);
  back(requestId, "ok=terminer");
}
