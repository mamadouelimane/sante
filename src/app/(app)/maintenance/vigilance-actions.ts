"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str, todayISO } from "@/lib/format";

const msg = (s: string) => encodeURIComponent(s);
const ISO = /^\d{4}-\d{2}-\d{2}$/;

export async function declareIncident(f: FormData) {
  await requireRole(["admin", "technique", "qualite", "medecin", "infirmier", "pharmacie", "labo", "imagerie"]);
  const supabase = await createClient();
  const occurred = String(f.get("occurred_at") ?? "");
  const { data, error } = await supabase.rpc("declare_device_incident", { p: {
    equipment_id: str(f.get("equipment_id")) ?? "", device_name: str(f.get("device_name")) ?? "", manufacturer: str(f.get("manufacturer")) ?? "", lot_number: str(f.get("lot_number")) ?? "",
    occurred_at: occurred ? new Date(occurred).toISOString() : "", location: str(f.get("location")) ?? "", description: str(f.get("description")) ?? "",
    consequence: String(f.get("consequence") ?? "aucune"), patient_involved: f.get("patient_involved") === "on", device_withdrawn: f.get("device_withdrawn") === "on" } });
  if (error) redirect(`/maintenance/materiovigilance/declarer?erreur=${msg(error.message.includes("check") ? "Décrivez l'incident (10 caractères au moins) et indiquez l'équipement ou le dispositif en cause." : error.message)}`);
  redirect(`/maintenance/materiovigilance/declarer?ok=${data}`);
}

export async function updateIncident(id: string, f: FormData) {
  await requireRole(["admin", "technique", "qualite"]);
  const supabase = await createClient();
  const status = String(f.get("status") ?? "");
  const d = String(f.get("authority_declared_on") ?? "");
  const { error } = await supabase.from("device_incidents").update({ status, analysis: str(f.get("analysis")), authority_declared_on: ISO.test(d) ? d : null, authority_reference: str(f.get("authority_reference")) }).eq("id", id);
  if (error) redirect(`/maintenance/materiovigilance/${id}?erreur=${msg(error.message.includes("check") ? "Indiquez la date de déclaration à l'autorité." : error.message)}`);
  revalidatePath("/maintenance/materiovigilance");
  redirect(`/maintenance/materiovigilance/${id}?ok=1`);
}

export async function addRecall(f: FormData) {
  const staff = await requireRole(["admin", "technique", "qualite"]);
  const supabase = await createClient();
  const d = String(f.get("issued_on") ?? "");
  const { data, error } = await supabase.from("device_recalls").insert({ clinic_id: staff.clinic_id, manufacturer: str(f.get("manufacturer")) ?? "", model: str(f.get("model")) ?? "", reference: str(f.get("reference")),
    title: str(f.get("title")) ?? "", issued_on: ISO.test(d) ? d : todayISO(), action_required: str(f.get("action_required")) ?? "", source: str(f.get("source")) }).select("id").single();
  if (error) redirect(`/maintenance/materiovigilance?erreur=${msg(error.message)}`);
  redirect(`/maintenance/materiovigilance/rappel/${data!.id}`);
}

export async function recordRecallAction(recallId: string, equipmentId: string, f: FormData) {
  const staff = await requireRole(["admin", "technique", "qualite"]);
  const supabase = await createClient();
  const { error } = await supabase.from("device_recall_actions").insert({ recall_id: recallId, equipment_id: equipmentId, clinic_id: staff.clinic_id, done_on: todayISO(), action: str(f.get("action")) ?? "" });
  if (error) redirect(`/maintenance/materiovigilance/rappel/${recallId}?erreur=${msg(error.message.includes("check") ? "Décrivez la mesure prise." : error.message)}`);
  revalidatePath(`/maintenance/materiovigilance/rappel/${recallId}`);
  redirect(`/maintenance/materiovigilance/rappel/${recallId}?ok=1`);
}
