"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";
import { COMPLAINT_CATEGORY, COMPLAINT_CHANNEL, COMPLAINT_SEVERITY, COMPLAINT_WRITE, RELATION } from "@/lib/complaints";
const msg = (s: string) => encodeURIComponent(s);
const one = (v: FormDataEntryValue | null, set: Record<string, unknown>, d: string) => (String(v ?? "") in set ? String(v) : d);

export async function createComplaint(f: FormData) {
  await requireRole(COMPLAINT_WRITE);
  const supabase = await createClient();
  let patientId = str(f.get("patient_id"));
  const file = str(f.get("file_number"));
  if (!patientId && file) {
    const { data: p } = await supabase.from("patients").select("id").eq("file_number", file).maybeSingle();
    if (!p) redirect(`/qualite/reclamations?erreur=${msg("Aucun patient avec le dossier " + file)}`);
    patientId = p!.id;
  }
  const { data, error } = await supabase.from("complaints").insert({
    patient_id: patientId, complainant: String(f.get("complainant") ?? "").trim(), relation: one(f.get("relation"), RELATION, "patient"),
    phone: str(f.get("phone")), channel: one(f.get("channel"), COMPLAINT_CHANNEL, "guichet"), category: one(f.get("category"), COMPLAINT_CATEGORY, "autre"),
    severity: one(f.get("severity"), COMPLAINT_SEVERITY, "mineure"), department_id: str(f.get("department_id")), description: String(f.get("description") ?? "").trim(),
  }).select("id").single();
  if (error) redirect(`/qualite/reclamations?erreur=${msg(error.message.includes("check") ? "Nom du réclamant et description obligatoires" : error.message)}`);
  revalidatePath("/qualite/reclamations");
  redirect(`/qualite/reclamations/${data!.id}?ok=cree`);
}

export async function updateComplaint(id: string, f: FormData) {
  const staff = await requireRole(COMPLAINT_WRITE);
  const supabase = await createClient();
  const action = String(f.get("action") ?? "");
  const patch: Record<string, unknown> = {};
  if (action === "prendre") Object.assign(patch, { status: "en_cours", assigned_to: staff.id });
  if (action === "repondre") {
    const response = String(f.get("response") ?? "").trim();
    if (response.length < 5) redirect(`/qualite/reclamations/${id}?erreur=${msg("Rédigez la réponse apportée")}`);
    Object.assign(patch, { status: "repondue", response, responded_at: new Date().toISOString(), responded_by: staff.id });
  }
  if (action === "clore") patch.status = "close";
  if (!Object.keys(patch).length) redirect(`/qualite/reclamations/${id}`);
  const { error } = await supabase.from("complaints").update(patch).eq("id", id);
  if (error) redirect(`/qualite/reclamations/${id}?erreur=${msg(error.message)}`);
  revalidatePath(`/qualite/reclamations/${id}`);
  redirect(`/qualite/reclamations/${id}?ok=${action}`);
}

export async function complaintToIncident(id: string) {
  await requireRole(["admin", "qualite"]);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("complaint_to_incident", { p_id: id });
  if (error) redirect(`/qualite/reclamations/${id}?erreur=${msg(error.message)}`);
  redirect(`/qualite/evenements/${data}`);
}

export async function saveComplaintSettings(f: FormData) {
  const staff = await requireRole(["admin", "qualite"]);
  const supabase = await createClient();
  const days = Math.min(90, Math.max(1, Number(f.get("response_days")) || 15));
  const { error } = await supabase.from("complaint_settings").upsert({ clinic_id: staff.clinic_id, response_days: days, ack_message: f.get("ack_message") === "on", updated_at: new Date().toISOString() });
  if (error) redirect(`/qualite/reclamations?erreur=${msg(error.message)}`);
  revalidatePath("/qualite/reclamations");
  redirect("/qualite/reclamations?ok=reglages");
}
