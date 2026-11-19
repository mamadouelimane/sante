"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";
import { FRONT } from "@/lib/types";

const list = (v: FormDataEntryValue | null) => String(v ?? "").split(",").map((x) => x.trim()).filter(Boolean);

async function patientFields(f: FormData) {
  const sex = str(f.get("sex"));
  const payer_id = str(f.get("payer_id"));
  let coverage_rate = 0;
  if (payer_id) {
    const raw = str(f.get("coverage_rate"));
    if (raw !== null) coverage_rate = Math.max(0, Math.min(100, parseInt(raw, 10) || 0));
    else {
      const supabase = await createClient();
      const { data } = await supabase.from("payers").select("rate").eq("id", payer_id).maybeSingle();
      coverage_rate = data?.rate ?? 0;
    }
  }
  return {
    nin: str(f.get("nin"))?.replace(/\s/g, "") ?? null,
    payer_id,
    coverage_rate,
    tariff_category_id: str(f.get("tariff_category_id")),
    member_number: str(f.get("member_number")),
    rights_until: str(f.get("rights_until")),
    allergies: list(f.get("allergies")),
    conditions: list(f.get("conditions")),
    blood_group: str(f.get("blood_group")),
    confidential: f.get("confidential") === "1",
    reminders_opt_out: f.get("reminders_opt_out") === "1",
    consent_at: ["accorde", "refuse"].includes(String(f.get("share_consent"))) ? new Date().toISOString() : null,
    share_consent: ["accorde", "refuse"].includes(String(f.get("share_consent"))) ? String(f.get("share_consent")) : "non_demande",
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
  const fields = await patientFields(f);
  if (!fields.first_name || !fields.last_name) redirect("/patients/nouveau?erreur=nom");
  if (fields.nin) {
    const { data: dup } = await supabase.from("patients").select("id, file_number").eq("nin", fields.nin).maybeSingle();
    if (dup) redirect(`/patients/${dup.id}?erreur=${encodeURIComponent(`Ce NIN existe déjà (dossier ${dup.file_number}) : dossier existant ouvert, aucun doublon créé.`)}`);
  }
  if (f.get("confirm_new") !== "1") {
    const { data: cands } = await supabase.rpc("find_duplicates", { p_first: fields.first_name, p_last: fields.last_name, p_birth: fields.birth_date, p_phone: fields.phone, p_nin: fields.nin, p_exclude: null });
    const top = ((cands ?? []) as { id: string; file_number: string; score: number }[]).find((c) => c.score >= 80);
    if (top) redirect(`/patients/nouveau?erreur=${encodeURIComponent(`Doublon probable avec le dossier ${top.file_number} : vérifiez puis cochez la confirmation pour créer un nouveau dossier.`)}`);
  }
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
  const { error } = await supabase.from("patients").update(await patientFields(f)).eq("id", id);
  if (error) redirect(`/patients/${id}?erreur=${encodeURIComponent(error.message)}`);
  revalidatePath(`/patients/${id}`);
  redirect(`/patients/${id}?ok=modifie`);
}

export async function breakGlass(id: string, f: FormData) {
  await requireRole(["admin", "medecin", "infirmier", "accueil", "labo", "caisse", "pharmacie", "direction"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("break_glass", { p_patient: id, p_reason: str(f.get("reason")) ?? "" });
  if (error) redirect(`/patients/${id}?erreur=${encodeURIComponent(error.message)}`);
  redirect(`/patients/${id}?ok=urgence`);
}
