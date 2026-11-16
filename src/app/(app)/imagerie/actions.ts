"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str, toInt } from "@/lib/format";
import { IMAGING_ROLES } from "@/lib/types";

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
  if (!patient || !exam) redirect(`${retry}&erreur=${msg("Choisissez le patient et l'examen.")}`);
  const { data, error } = await supabase.from("imaging_orders").insert({
    clinic_id: staff.clinic_id, patient_id: patient, visit_id: visit, admission_id: str(f.get("admission_id")),
    exam_id: exam!.id, exam_name: exam!.name, modality: exam!.modality, price: exam!.price,
    urgency: f.get("urgency") === "urgente" ? "urgente" : "normale",
    clinical_info: String(f.get("clinical_info") ?? "").trim(), question: str(f.get("question")),
    pregnancy: ["non", "oui", "inconnue"].includes(String(f.get("pregnancy"))) ? String(f.get("pregnancy")) : "na",
    requested_by: staff.id,
  }).select("id").single();
  if (error) redirect(`${retry}&erreur=${msg(error.message.includes("clinical_info") ? "Renseignements cliniques obligatoires (10 caractères au moins) : ils justifient l'examen." : error.message)}`);
  redirect(`/imagerie/${data!.id}?ok=demandee`);
}

export async function scheduleImaging(id: string, f: FormData) {
  await requireRole(["admin", "imagerie", "accueil", "medecin"]);
  const supabase = await createClient();
  const at = str(f.get("scheduled_at"));
  const { error } = await supabase.from("imaging_orders").update({ status: "planifiee", scheduled_at: at ? new Date(at).toISOString() : null }).eq("id", id);
  if (error) back(id, `erreur=${msg(error.message)}`);
  revalidatePath(`/imagerie/${id}`);
  back(id, "ok=planifiee");
}

export async function performImaging(id: string, f: FormData) {
  await requireRole(["admin", "imagerie", "medecin"]);
  const supabase = await createClient();
  const { error } = await supabase.from("imaging_orders").update({
    status: "realisee", technique: str(f.get("technique")), dose: str(f.get("dose")), pacs_url: safeUrl(f.get("pacs_url")),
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

function safeUrl(v: FormDataEntryValue | null) {
  const s = str(v);
  if (!s) return null;
  try { const u = new URL(s); return ["http:", "https:"].includes(u.protocol) ? u.toString() : null; } catch { return null; }
}
