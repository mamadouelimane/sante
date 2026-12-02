"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";
import { WARD_ROLES } from "@/lib/types";
import { afterSave, retryUrl } from "@/lib/retour";

const msg = (m: string) => encodeURIComponent(m);
function friendly(e: { message: string; code?: string }) {
  if (e.code === "23505" && e.message.includes("one_per_patient")) return "Ce patient a déjà un séjour en cours.";
  if (e.code === "23505" && e.message.includes("one_per_bed")) return "Ce lit vient d'être attribué à un autre patient.";
  return e.message;
}

export async function admitPatient(f: FormData) {
  const staff = await requireRole(WARD_ROLES);
  const supabase = await createClient();
  const patient_id = str(f.get("patient_id"));
  const bed_id = str(f.get("bed_id"));
  const ward_id = str(f.get("ward_id"));
  const er_id = str(f.get("er_id"));
  if (!patient_id || (!bed_id && !ward_id)) redirect(retryUrl(f, patient_id, `/admissions/nouvelle?patient=${patient_id ?? ""}&erreur=${msg("Choisissez un patient et un lit (ou au moins une unité).")}`));
  let ward = ward_id;
  if (bed_id) {
    const { data: b } = await supabase.from("beds").select("ward_id").eq("id", bed_id).maybeSingle();
    ward = b?.ward_id ?? ward;
  }
  const { data, error } = await supabase.from("admissions").insert({
    clinic_id: staff.clinic_id, patient_id, ward_id: ward, bed_id,
    doctor_id: str(f.get("doctor_id")), source: str(f.get("source")) ?? "consultation",
    reason: str(f.get("reason")), diagnosis: str(f.get("diagnosis")),
    rights_checked: f.get("rights_checked") === "1", companion: f.get("companion") === "1", created_by: staff.id,
  }).select("id").single();
  if (error) redirect(retryUrl(f, patient_id, `/admissions/nouvelle?patient=${patient_id}&erreur=${msg(friendly(error))}`));
  if (er_id) await supabase.from("er_visits").update({ status: "sorti", orientation: "hospitalisation", admission_id: data.id }).eq("id", er_id);
  revalidatePath("/lits");
  redirect(afterSave(f, patient_id!, "admission", `/admissions/${data.id}?ok=admis`));
}

export async function transferBed(id: string, f: FormData) {
  await requireRole(WARD_ROLES);
  const supabase = await createClient();
  const bed_id = str(f.get("bed_id"));
  if (!bed_id) redirect(`/admissions/${id}?erreur=${msg("Choisissez le lit de destination.")}`);
  const { error } = await supabase.from("admissions").update({ bed_id }).eq("id", id).eq("status", "en_cours");
  if (error) redirect(`/admissions/${id}?erreur=${msg(friendly(error))}`);
  revalidatePath("/lits");
  redirect(`/admissions/${id}?ok=transfere`);
}

export async function updateStay(id: string, f: FormData) {
  await requireRole(WARD_ROLES);
  const supabase = await createClient();
  const { error } = await supabase.from("admissions").update({
    diagnosis: str(f.get("diagnosis")), doctor_id: str(f.get("doctor_id")), rights_checked: f.get("rights_checked") === "1",
    expected_discharge: str(f.get("expected_discharge")), companion: f.get("companion") === "1",
  }).eq("id", id);
  if (error) redirect(`/admissions/${id}?erreur=${msg(error.message)}`);
  redirect(`/admissions/${id}?ok=modifie`);
}

export async function dischargePatient(id: string, f: FormData) {
  await requireRole(WARD_ROLES);
  const supabase = await createClient();
  const status = str(f.get("status")) ?? "sortie";
  if (!["sortie", "transfere", "decede"].includes(status)) redirect(`/admissions/${id}?erreur=${msg("Mode de sortie invalide.")}`);
  const summary = str(f.get("discharge_summary"));
  if (!summary) redirect(`/admissions/${id}?erreur=${msg("Le compte rendu de sortie est obligatoire.")}`);
  const { error } = await supabase.from("admissions").update({
    status, discharge_summary: summary, diagnosis: str(f.get("diagnosis")) ?? undefined,
  }).eq("id", id).eq("status", "en_cours");
  if (error) redirect(`/admissions/${id}?erreur=${msg(error.message)}`);
  revalidatePath("/lits");
  redirect(`/admissions/${id}?ok=sorti`);
}

export async function setBedStatus(bedId: string, status: "libre" | "nettoyage" | "bloque") {
  await requireRole(WARD_ROLES);
  const supabase = await createClient();
  const { data: b } = await supabase.from("beds").select("status").eq("id", bedId).maybeSingle();
  if (!b || b.status === "occupe") redirect(`/lits?erreur=${msg("Un lit occupé ne peut être modifié que par la sortie ou le transfert du patient.")}`);
  await supabase.from("beds").update({ status }).eq("id", bedId);
  revalidatePath("/lits");
  redirect("/lits");
}

/** Demande de lit (urgences, consultation, bloc…) : visible au tableau des lits jusqu'à l'admission. */
export async function createBedRequest(f: FormData) {
  await requireRole(WARD_ROLES);
  const supabase = await createClient();
  const patient_id = str(f.get("patient_id"));
  const back = (m: string): never => redirect(`/lits/demande?patient=${patient_id ?? ""}&erreur=${msg(m)}`);
  if (!patient_id) back("Patient manquant.");
  const { error } = await supabase.from("bed_requests").insert({
    patient_id, ward_id: str(f.get("ward_id")), origin: str(f.get("origin")) ?? "urgences", priority: f.get("priority") === "urgente" ? "urgente" : "normale",
    reason: str(f.get("reason")) ?? "",
  });
  if (error) back(error.code === "23505" ? "Ce patient a déjà une demande de lit en attente." : error.message);
  revalidatePath("/lits");
  redirect("/lits?ok=demande");
}

export async function cancelBedRequest(id: string, f: FormData) {
  const staff = await requireRole(WARD_ROLES);
  const supabase = await createClient();
  await supabase.from("bed_requests").update({ status: "annulee", handled_by: staff.id, handled_at: new Date().toISOString(), note: str(f.get("note")) }).eq("id", id).eq("status", "en_attente");
  revalidatePath("/lits");
  redirect("/lits?ok=annulee");
}
