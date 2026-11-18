"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";
import { REF_CARE, REF_RECEIVE, REF_SEND } from "@/lib/referrals";

const enc = encodeURIComponent;
const icd = (v: FormDataEntryValue | null) => (str(v)?.split(/\s/)[0] ?? null) || null;

/** Référence d'un patient de l'établissement vers un autre (sortante), ou enregistrement d'une référence papier reçue (entrante). */
export async function createReferral(f: FormData) {
  const staff = await requireRole([...new Set([...REF_SEND, ...REF_RECEIVE])]);
  const supabase = await createClient();
  const direction = f.get("direction") === "entrante" ? "entrante" : "sortante";
  const back = `/references/nouvelle?sens=${direction}${f.get("patient_id") ? `&patient=${f.get("patient_id")}` : ""}`;
  let patientId = str(f.get("patient_id"));
  if (!patientId && str(f.get("file_number"))) {
    const { data: p } = await supabase.from("patients").select("id").eq("file_number", str(f.get("file_number"))!).maybeSingle();
    if (!p) redirect(`${back}&erreur=${enc("Aucun patient avec ce numéro de dossier.")}`);
    patientId = p.id;
  }
  const facility = str(f.get("facility_id"));
  const { data, error } = await supabase.from("referrals").insert({
    clinic_id: staff.clinic_id, direction, patient_id: patientId, facility_id: facility, facility_name: str(f.get("facility_name")) ?? "",
    specialty: str(f.get("specialty")), urgency: f.get("urgency") === "urgente" ? "urgente" : "normale", reason: str(f.get("reason")) ?? "",
    clinical_summary: str(f.get("clinical_summary")), icd_code: icd(f.get("icd")), treatments: str(f.get("treatments")), vitals: str(f.get("vitals")),
    transport: ["ambulance", "personnel", "transport_commun", "autre"].includes(String(f.get("transport"))) ? String(f.get("transport")) : "personnel",
    accompanied_by: str(f.get("accompanied_by")), referred_by_name: direction === "entrante" ? str(f.get("referred_by_name")) : null,
    share_consent: f.get("share_consent") === "1",
  }).select("id").single();
  if (error) redirect(`${back}&erreur=${enc(error.code === "23503" ? "Code CIM-10 inconnu." : error.message)}`);
  revalidatePath("/references");
  redirect(`/references/${data.id}?ok=${direction === "sortante" ? "envoyee" : "enregistree"}`);
}

export async function receiveReferral(id: string, f: FormData) {
  await requireRole(REF_RECEIVE);
  const supabase = await createClient();
  let patient: string | null = null;
  const fileNumber = str(f.get("file_number"));
  if (fileNumber) {
    const { data: p } = await supabase.from("patients").select("id").eq("file_number", fileNumber).maybeSingle();
    if (!p) redirect(`/references/${id}?erreur=${enc("Aucun patient avec ce numéro de dossier.")}`);
    patient = p.id;
  }
  const { error } = await supabase.rpc("receive_referral", { p_referral: id, p_patient: patient });
  if (error) redirect(`/references/${id}?erreur=${enc(error.message)}`);
  revalidatePath(`/references/${id}`);
  redirect(`/references/${id}?ok=accueilli`);
}

export async function updateReferral(id: string, status: string, f: FormData) {
  await requireRole(REF_CARE);
  const supabase = await createClient();
  const { error } = await supabase.rpc("update_referral", { p_referral: id, p_status: status, p_counter: str(f.get("counter")) ?? "", p_counter_icd: icd(f.get("counter_icd")) ?? "", p_refusal: str(f.get("refusal")) ?? "" });
  if (error) redirect(`/references/${id}?erreur=${enc(error.message)}`);
  revalidatePath(`/references/${id}`);
  redirect(`/references/${id}?ok=${status}`);
}

// ---- annuaire
export async function saveFacility(f: FormData) {
  const staff = await requireRole(["admin"]);
  const supabase = await createClient();
  const id = str(f.get("id"));
  const row = { clinic_id: staff.clinic_id, name: str(f.get("name")) ?? "", level: str(f.get("level")) ?? "autre", region: str(f.get("region")), district: str(f.get("district")),
    phone: str(f.get("phone")), email: str(f.get("email")), linked_clinic_id: str(f.get("linked_clinic_id")), active: f.get("active") !== "0" };
  if (!row.name) redirect(`/parametres/etablissements?erreur=${enc("Nom obligatoire.")}`);
  const { error } = id ? await supabase.from("partner_facilities").update(row).eq("id", id) : await supabase.from("partner_facilities").insert(row);
  if (error) redirect(`/parametres/etablissements?erreur=${enc(error.code === "23505" ? "Cet établissement est déjà dans l'annuaire." : error.message)}`);
  revalidatePath("/parametres/etablissements");
  redirect("/parametres/etablissements?ok=1");
}
