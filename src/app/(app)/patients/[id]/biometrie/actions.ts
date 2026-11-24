"use server";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { can, getStaff } from "@/lib/session";
import { seal, secretsKeyConfigured, unseal } from "@/lib/secrets";

const FINGERS = ["pouce_droit", "index_droit", "pouce_gauche", "index_gauche"];
async function guard(patientId: string) {
  const staff = await getStaff();
  if (!can(staff, ["admin", "accueil", "medecin", "infirmier"])) throw new Error("Accès refusé");
  const supabase = await createClient();
  const { data: p } = await supabase.from("patients").select("id").eq("id", patientId).maybeSingle(); // RLS : même établissement
  if (!p) throw new Error("Patient introuvable");
  const { data: c } = await supabase.from("clinics").select("biometric_mode").eq("id", staff.clinic_id).single();
  return { staff, supabase, mode: c?.biometric_mode as string };
}

export async function enrollFingerprint(patientId: string, finger: string, template: string, quality: number | null, simulated: boolean) {
  try {
    const { staff, supabase, mode } = await guard(patientId);
    if (mode === "desactive") return { error: "Biométrie désactivée" };
    if (simulated !== (mode === "simulation")) return { error: "Mode incohérent" };
    if (!FINGERS.includes(finger) || !/^[A-Za-z0-9+/=_-]{32,20000}$/.test(template)) return { error: "Gabarit invalide" };
    if (!simulated && !secretsKeyConfigured()) return { error: "Clé maîtresse GRAVITY_SECRETS_KEY absente du serveur : enregistrement d'empreintes réelles impossible" };
    const { error } = await createServiceClient().from("patient_biometrics").upsert({
      patient_id: patientId, clinic_id: staff.clinic_id, finger, template: seal(template)!, quality, simulated, consent_at: new Date().toISOString(), enrolled_by: staff.id, enrolled_at: new Date().toISOString(),
    });
    if (error) return { error: error.message };
    await supabase.rpc("log_access", { p_patient: patientId, p_resource: "biometrie_enrolement", p_resource_id: null });
    return { ok: true };
  } catch (e) { return { error: (e as Error).message }; }
}

/** Gabarit enregistré, transmis au poste pour la comparaison 1:1 par l'agent local. */
export async function fingerprintTemplate(patientId: string) {
  try {
    const { supabase } = await guard(patientId);
    const { data } = await createServiceClient().from("patient_biometrics").select("finger, template, format, simulated").eq("patient_id", patientId).maybeSingle();
    if (!data) return { error: "Aucune empreinte enregistrée" };
    await supabase.rpc("log_access", { p_patient: patientId, p_resource: "biometrie_verification", p_resource_id: null });
    return { finger: data.finger, format: data.format, simulated: data.simulated, template: unseal(data.template)! };
  } catch (e) { return { error: (e as Error).message }; }
}

export async function deleteFingerprint(patientId: string) {
  try {
    const { supabase } = await guard(patientId);
    await createServiceClient().from("patient_biometrics").delete().eq("patient_id", patientId);
    await supabase.rpc("log_access", { p_patient: patientId, p_resource: "biometrie_suppression", p_resource_id: null });
    return { ok: true };
  } catch (e) { return { error: (e as Error).message }; }
}
