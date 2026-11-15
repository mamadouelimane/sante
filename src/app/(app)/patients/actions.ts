"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";
import { FRONT } from "@/lib/types";

function patientFields(f: FormData) {
  const sex = str(f.get("sex"));
  return {
    first_name: str(f.get("first_name")) ?? "",
    last_name: str(f.get("last_name")) ?? "",
    sex: sex === "F" || sex === "M" ? sex : null,
    birth_date: str(f.get("birth_date")),
    phone: str(f.get("phone")),
    address: str(f.get("address")),
    emergency_contact: str(f.get("emergency_contact")),
    insurance: str(f.get("insurance")),
  };
}

export async function createPatient(f: FormData) {
  const staff = await requireRole(FRONT);
  const supabase = await createClient();
  const fields = patientFields(f);
  if (!fields.first_name || !fields.last_name) redirect("/patients/nouveau?erreur=nom");
  const { data, error } = await supabase
    .from("patients")
    .insert({ ...fields, clinic_id: staff.clinic_id, created_by: staff.id, file_number: "" })
    .select("id")
    .single();
  if (error) redirect(`/patients/nouveau?erreur=${encodeURIComponent(error.message)}`);
  const next = str(f.get("next"));
  if (next === "file") {
    await supabase.from("opd_visits").insert({ clinic_id: staff.clinic_id, patient_id: data.id, reason: str(f.get("reason")) });
    redirect("/opd?ok=ajoute");
  }
  redirect(`/patients/${data.id}?ok=cree`);
}

export async function updatePatient(id: string, f: FormData) {
  await requireRole(FRONT);
  const supabase = await createClient();
  const { error } = await supabase.from("patients").update(patientFields(f)).eq("id", id);
  if (error) redirect(`/patients/${id}?erreur=${encodeURIComponent(error.message)}`);
  revalidatePath(`/patients/${id}`);
  redirect(`/patients/${id}?ok=modifie`);
}
