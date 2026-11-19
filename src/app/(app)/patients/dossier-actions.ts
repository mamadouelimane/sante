"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str, toInt } from "@/lib/format";
import { VACCINES } from "@/lib/vaccines";

const enc = encodeURIComponent;
const KINDS = ["certificat_medical", "arret_travail", "certificat_aptitude", "certificat_grossesse", "certificat_vaccination", "courrier", "compte_rendu", "certificat_lesions", "attestation_hospitalisation", "attestation_presence"];

export async function addVaccination(patientId: string, f: FormData) {
  const staff = await requireRole(["admin", "medecin", "infirmier"]);
  const supabase = await createClient();
  const [vaccine, dose] = String(f.get("dose_key") ?? "").split(":");
  const back = `/patients/${patientId}/vaccination`;
  if (!VACCINES[vaccine]) redirect(`${back}?erreur=${enc("Choisissez le vaccin.")}`);
  const elsewhere = f.get("elsewhere") === "1";
  const { error } = await supabase.from("vaccinations").insert({
    clinic_id: staff.clinic_id, patient_id: patientId, vaccine, dose: toInt(dose ?? f.get("dose"), 1), given_on: str(f.get("given_on")),
    lot_number: str(f.get("lot_number")), site: str(f.get("site")), strategy: str(f.get("strategy")) ?? "fixe", notes: str(f.get("notes")),
    given_elsewhere: elsewhere, given_by_name: elsewhere ? (str(f.get("given_by_name")) ?? "Carnet papier") : null,
  });
  if (error) redirect(`${back}?erreur=${enc(error.code === "23505" ? "Cette dose est déjà enregistrée." : error.message)}`);
  revalidatePath(back);
  redirect(`${back}?ok=1`);
}

export async function deleteVaccination(patientId: string, id: string) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const supabase = await createClient();
  await supabase.from("vaccinations").delete().eq("id", id);
  revalidatePath(`/patients/${patientId}/vaccination`);
  redirect(`/patients/${patientId}/vaccination?ok=supprime`);
}

export async function createDocument(patientId: string, f: FormData) {
  const staff = await requireRole(["admin", "medecin"]);
  const supabase = await createClient();
  const kind = String(f.get("kind"));
  const back = `/patients/${patientId}/documents?type=${kind}`;
  if (!KINDS.includes(kind)) redirect(`${back}&erreur=${enc("Type de document inconnu.")}`);
  const { data, error } = await supabase.from("medical_documents").insert({
    clinic_id: staff.clinic_id, patient_id: patientId, kind, title: str(f.get("title")) ?? "", body: str(f.get("body")) ?? "",
    start_date: str(f.get("start_date")), end_date: str(f.get("end_date")), recipient: str(f.get("recipient")),
  }).select("id").single();
  if (error) redirect(`${back}&erreur=${enc(error.message)}`);
  revalidatePath(`/patients/${patientId}/documents`);
  redirect(`/documents/${data.id}?ok=1`);
}

export async function cancelDocument(id: string, f: FormData) {
  await requireRole(["admin", "medecin"]);
  const supabase = await createClient();
  const { error } = await supabase.from("medical_documents").update({ cancelled_at: new Date().toISOString(), cancel_reason: str(f.get("reason")) }).eq("id", id);
  if (error) redirect(`/documents/${id}?erreur=${enc(error.message)}`);
  revalidatePath(`/documents/${id}`);
  redirect(`/documents/${id}?ok=annule`);
}
