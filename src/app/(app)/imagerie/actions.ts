"use server";
import { viewerLink } from "@/lib/pacs";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str, toInt } from "@/lib/format";
import { IMAGING_ROLES } from "@/lib/types";
import { afterSave, retryUrl } from "@/lib/retour";

const back = (id: string, q: string) => redirect(`/imagerie/${id}?${q}`);
const msg = (s: string) => encodeURIComponent(s);

export async function requestImaging(f: FormData) {
  const staff = await requireRole(["admin", "medecin", "infirmier"]);
  const supabase = await createClient();
  const patient = str(f.get("patient_id"));
  const examId = str(f.get("exam_id"));
  const visit = str(f.get("visit_id"));
  const retry = `/imagerie/nouvelle?patient=${patient ?? ""}${visit ? `&visit=${visit}` : ""}`;
  const { data: exam } = examId ? await supabase.from("imaging_exams").select("id, name, modality, price").eq("id", examId).maybeSingle() : { data: null };
  if (!patient || !exam) redirect(retryUrl(f, patient, `${retry}&erreur=${msg("Choisissez le patient et l'examen.")}`));
  const { data, error } = await supabase.from("imaging_orders").insert({
    clinic_id: staff.clinic_id, patient_id: patient, visit_id: visit, admission_id: str(f.get("admission_id")),
    exam_id: exam!.id, exam_name: exam!.name, modality: exam!.modality, price: exam!.price,
    urgency: f.get("urgency") === "urgente" ? "urgente" : "normale",
    clinical_info: String(f.get("clinical_info") ?? "").trim(), question: str(f.get("question")),
    pregnancy: ["non", "oui", "inconnue"].includes(String(f.get("pregnancy"))) ? String(f.get("pregnancy")) : "na",
    requested_by: staff.id,
  }).select("id").single();
  if (error) redirect(retryUrl(f, patient, `${retry}&erreur=${msg(error.message.includes("clinical_info") ? "Renseignements cliniques obligatoires (10 caractères au moins) : ils justifient l'examen." : error.message)}`));
  redirect(afterSave(f, patient!, "imagerie", `/imagerie/${data!.id}?ok=demandee`));
}

export async function scheduleImaging(id: string, f: FormData) {
  await requireRole(["admin", "imagerie", "accueil", "medecin"]);
  const supabase = await createClient();
  const at = str(f.get("scheduled_at"));
  const { error } = await supabase.from("imaging_orders").update({ status: "planifiee", scheduled_at: at ? new Date(at).toISOString() : null, device_id: str(f.get("device_id")) }).eq("id", id);
  if (error) back(id, `erreur=${msg(error.message)}`);
  revalidatePath(`/imagerie/${id}`);
  back(id, "ok=planifiee");
}

export async function performImaging(id: string, f: FormData) {
  await requireRole(["admin", "imagerie", "medecin"]);
  const supabase = await createClient();
  const { error } = await supabase.from("imaging_orders").update({
    status: "realisee", technique: str(f.get("technique")), dose: str(f.get("dose")), pacs_url: safeUrl(f.get("pacs_url")),
    ctdivol: num(f.get("ctdivol")), dlp: num(f.get("dlp")), dap: num(f.get("dap")),
    contrast_used: f.get("contrast_used") === "1", contrast_product: str(f.get("contrast_product")), contrast_dose: str(f.get("contrast_dose")),
    contrast_lot: str(f.get("contrast_lot")), contrast_override: str(f.get("contrast_override")),
  }).eq("id", id);
  if (error) back(id, `erreur=${msg(error.message)}`);
  revalidatePath(`/imagerie/${id}`);
  back(id, "ok=realisee");
}

export async function saveReport(id: string, f: FormData) {
  const validate = f.get("validate") === "1";
  await requireRole(validate ? ["admin", "medecin"] : ["admin", "medecin", "imagerie"]);
  const supabase = await createClient();
  const { error } = await supabase.from("imaging_orders").update({
    findings: str(f.get("findings")), conclusion: str(f.get("conclusion")), critical: f.get("critical") === "1",
    pacs_url: safeUrl(f.get("pacs_url")), ...(validate ? { status: "validee" } : {}),
    rads_system: str(f.get("rads_system")), rads_category: str(f.get("rads_system")) ? str(f.get("rads_category")) : null,
    recommendation: str(f.get("recommendation")), followup_months: str(f.get("followup_months")) ? toInt(f.get("followup_months")) : null,
  }).eq("id", id);
  if (error) back(id, `erreur=${msg(error.message)}`);
  revalidatePath(`/imagerie/${id}`);
  back(id, `ok=${validate ? "validee" : "brouillon"}`);
}

export async function addAddendum(id: string, f: FormData) {
  const staff = await requireRole(["admin", "medecin"]);
  const supabase = await createClient();
  const text = str(f.get("addendum"));
  if (!text) back(id, `erreur=${msg("Addendum vide.")}`);
  const { data: o } = await supabase.from("imaging_orders").select("addendum").eq("id", id).single();
  const line = `[${new Date().toLocaleString("fr-FR", { timeZone: "Africa/Dakar" })} — ${staff.full_name}] ${text}`;
  const { error } = await supabase.from("imaging_orders").update({ addendum: o?.addendum ? `${o.addendum}\n${line}` : line }).eq("id", id);
  if (error) back(id, `erreur=${msg(error.message)}`);
  revalidatePath(`/imagerie/${id}`);
  back(id, "ok=addendum");
}

export async function cancelImaging(id: string, f: FormData) {
  await requireRole(IMAGING_ROLES);
  const supabase = await createClient();
  const { error } = await supabase.from("imaging_orders").update({ status: "annulee", cancel_reason: str(f.get("cancel_reason")) }).eq("id", id);
  if (error) back(id, `erreur=${msg(error.message)}`);
  revalidatePath("/imagerie");
  back(id, "ok=annulee");
}

export async function saveExam(f: FormData) {
  const staff = await requireRole(["admin"]);
  const supabase = await createClient();
  const id = str(f.get("id"));
  const row = { name: str(f.get("name")), modality: String(f.get("modality") ?? "autre"), body_part: str(f.get("body_part")),
    price: Math.max(0, toInt(f.get("price"))), preparation: str(f.get("preparation")), active: f.get("active") !== "0" };
  const { error } = id
    ? await supabase.from("imaging_exams").update(row).eq("id", id)
    : await supabase.from("imaging_exams").insert({ ...row, clinic_id: staff.clinic_id });
  if (error) redirect(`/imagerie/catalogue?erreur=${msg(error.message)}`);
  revalidatePath("/imagerie/catalogue");
  redirect("/imagerie/catalogue?ok=1");
}

function num(v: FormDataEntryValue | null) {
  const s = String(v ?? "").trim().replace(",", ".");
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function safeUrl(v: FormDataEntryValue | null) {
  const s = str(v);
  if (!s) return null;
  try { const u = new URL(s); return ["http:", "https:"].includes(u.protocol) ? u.toString() : null; } catch { return null; }
}

/** Télé-radiologie : demande de lecture par un radiologue d'un établissement partenaire (télé-expertise). */
export async function requestRemoteReading(orderId: string, f: FormData) {
  await requireRole(["admin", "medecin", "imagerie"]);
  const supabase = await createClient();
  const { data: o } = await supabase.from("imaging_orders").select("number, exam_name, modality, clinical_info, question, patient_id, urgency, study_uid, study_instances").eq("id", orderId).maybeSingle();
  if (!o) redirect(`/imagerie/${orderId}?erreur=${encodeURIComponent("Examen introuvable.")}`);
  const { data: s } = await supabase.from("pacs_settings").select("viewer_url").maybeSingle();
  const link = viewerLink(s?.viewer_url, o!.study_uid);
  const summary = [`Examen : ${o!.exam_name} (n° d'accès ${o!.number})`, `Renseignements cliniques : ${o!.clinical_info}`,
    o!.study_uid ? `Étude DICOM : ${o!.study_uid}${o!.study_instances ? ` (${o!.study_instances} images)` : ""}` : "Images non encore reçues par le PACS",
    link ? `Visionneuse : ${link}` : "", str(f.get("note")) ?? ""].filter(Boolean).join("\n");
  const { data, error } = await supabase.rpc("request_expertise", {
    p_patient: o!.patient_id, p_facility: String(f.get("facility_id") ?? ""), p_specialty: "Radiologie", p_urgency: o!.urgency === "urgente" ? "urgente" : "normale",
    p_question: o!.question ? `Lecture et interprétation demandées : ${o!.question}` : `Lecture et interprétation de l'examen : ${o!.exam_name}`, p_summary: summary, p_share_identity: false,
  });
  if (error) redirect(`/imagerie/${orderId}?erreur=${encodeURIComponent(error.message)}`);
  redirect(`/telesante/expertise/${data}?ok=envoyee`);
}

/** Le radiologue reprend la pré-lecture (copiée en brouillon, à corriger) ou l'écarte avec un motif. */
export async function decideAiRead(id: string, readId: string, decision: "reprise" | "ecartee", f: FormData) {
  await requireRole(["admin", "medecin", "imagerie"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("decide_ai_read", { p_read: readId, p_decision: decision, p_note: str(f.get("note")) });
  if (error) back(id, `erreur=${msg(error.message)}`);
  if (decision === "reprise") {
    const [{ data: r }, { data: o }] = await Promise.all([
      supabase.from("imaging_ai_reads").select("findings, conclusion").eq("id", readId).single(),
      supabase.from("imaging_orders").select("findings, conclusion").eq("id", id).single(),
    ]);
    await supabase.from("imaging_orders").update({
      findings: o?.findings?.trim() ? `${o.findings.trimEnd()}\n\n${r!.findings}` : r!.findings,
      conclusion: o?.conclusion?.trim() ? o.conclusion : r!.conclusion,
    }).eq("id", id);
  }
  revalidatePath(`/imagerie/${id}`);
  back(id, `ok=${decision === "reprise" ? "ia_reprise" : "ia_ecartee"}`);
}
