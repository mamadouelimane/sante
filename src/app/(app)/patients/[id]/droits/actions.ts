"use server";
import { redirect } from "next/navigation";
import { createHash } from "node:crypto";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { ipsBundle } from "@/lib/fhir-clinical";
import { logAccess } from "@/lib/refs";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";
import { patientResource } from "@/lib/fhir";
import { apiCoverage, apiDppSend, apiPublish, simulateDppSend, apiSearch, getConnector, normNin, simulateCoverage, simulatePublish, simulateSearch, type LocalPatient, type RegistryAnswer } from "@/lib/national";

const go = (pid: string, q: string): never => redirect(`/patients/${pid}/droits?${q}`);
const err = (pid: string, m: string): never => go(pid, `erreur=${encodeURIComponent(m)}`);

async function loadPatient(id: string) {
  const supabase = await createClient();
  const { data } = await supabase.from("patients").select("id, first_name, last_name, sex, birth_date, phone, address, nin, file_number, updated_at, payer_id, member_number, national_id").eq("id", id).maybeSingle();
  if (!data) err(id, "Dossier introuvable.");
  return { supabase, p: data as LocalPatient & { payer_id: string | null; member_number: string | null; national_id: string | null } };
}

/** Interroge le service d'éligibilité (ou la simulation) puis met à jour la couverture du dossier. */
export async function checkCoverage(patientId: string, f: FormData) {
  await requireRole(["admin", "accueil", "caisse", "medecin", "infirmier"]);
  const { supabase, p } = await loadPatient(patientId);
  const payerId = str(f.get("payer_id"));
  if (!payerId) err(patientId, "Choisissez l'organisme à interroger.");
  const { data: payer } = await supabase.from("payers").select("id, name, kind, rate").eq("id", payerId!).maybeSingle();
  if (!payer) err(patientId, "Organisme introuvable.");
  const member = str(f.get("member_number"));
  const nin = normNin(str(f.get("nin")) ?? p.nin);
  if (!member && !nin) err(patientId, "Indiquez le numéro d'adhérent ou le NIN du patient.");
  const c = await getConnector(supabase, "csu");
  if (c.mode === "desactive") err(patientId, "La vérification en ligne est désactivée : utilisez la saisie manuelle de l'attestation.");
  const q = { nin, member_number: member, payer_name: payer!.name, payer_rate: payer!.rate, last_name: p.last_name, first_name: p.first_name };
  const a = c.mode === "api" ? await apiCoverage(c, q) : simulateCoverage(q);
  const { error } = await supabase.rpc("record_coverage_check", {
    p_patient: patientId, p_payer: payerId, p_member: member, p_nin: nin, p_mode: c.mode, p_result: a.result,
    p_rate: a.rate ?? null, p_until: a.rights_until ?? null, p_regime: a.regime ?? null, p_beneficiary: a.beneficiary ?? null,
    p_reference: a.reference ?? null, p_error: a.error ?? null, p_ms: a.ms, p_apply: a.result === "ouverts" || a.result === "fermes",
  });
  if (error) err(patientId, error.message);
  go(patientId, `verif=${a.result}`);
}

/** Saisie d'une attestation présentée par le patient quand le service est indisponible. */
export async function manualCoverage(patientId: string, f: FormData) {
  await requireRole(["admin", "accueil", "caisse"]);
  const { supabase } = await loadPatient(patientId);
  const payerId = str(f.get("payer_id"));
  const until = str(f.get("rights_until"));
  const rate = Number(f.get("rate"));
  if (!payerId) err(patientId, "Choisissez l'organisme.");
  if (!until) err(patientId, "Indiquez la date de fin de droits portée sur l'attestation.");
  if (!Number.isInteger(rate) || rate < 0 || rate > 100) err(patientId, "Taux de prise en charge invalide.");
  const { error } = await supabase.rpc("record_coverage_check", {
    p_patient: patientId, p_payer: payerId, p_member: str(f.get("member_number")), p_nin: null, p_mode: "manuel", p_result: "ouverts",
    p_rate: rate, p_until: until, p_regime: null, p_beneficiary: null, p_reference: str(f.get("reference")), p_error: null, p_ms: null, p_apply: true,
  });
  if (error) err(patientId, error.message);
  go(patientId, "verif=manuel");
}

async function logExchange(supabase: Awaited<ReturnType<typeof createClient>>, pid: string, action: "recherche" | "publication", mode: string, a: RegistryAnswer) {
  const { data } = await supabase.rpc("log_registry_exchange", {
    p_patient: pid, p_action: action, p_mode: mode, p_status: a.status, p_national_id: a.candidates.length === 1 ? a.candidates[0].national_id : null,
    p_detail: { candidats: a.candidates }, p_error: a.error ?? null, p_ms: a.ms,
  });
  return data as string | null;
}

/** Recherche le patient au registre national ; s'il est trouvé, les candidats s'affichent pour confirmation. */
export async function searchRegistry(patientId: string) {
  await requireRole(["admin", "accueil", "medecin", "infirmier"]);
  const { supabase, p } = await loadPatient(patientId);
  const c = await getConnector(supabase, "registre_patients");
  if (c.mode === "desactive") err(patientId, "Le raccordement au registre national est désactivé (Paramètres › Connecteurs nationaux).");
  const a = c.mode === "api" ? await apiSearch(c, p) : simulateSearch(p);
  const ex = await logExchange(supabase, patientId, "recherche", c.mode, a);
  if (a.status === "erreur") err(patientId, `Registre national : ${a.error}`);
  if (a.status === "introuvable") go(patientId, "registre=introuvable");
  go(patientId, `recherche=${ex}`);
}

/** Rattache le dossier à l'identifiant national choisi parmi les candidats. */
export async function linkNational(patientId: string, f: FormData) {
  await requireRole(["admin", "accueil", "medecin"]);
  const { supabase } = await loadPatient(patientId);
  const id = str(f.get("national_id"));
  if (!id) err(patientId, "Identifiant national manquant.");
  if (f.get("confirm") !== "on") err(patientId, "Confirmez que l'identité correspond (pièce d'identité vérifiée).");
  const c = await getConnector(supabase, "registre_patients");
  const { error } = await supabase.rpc("link_national_id", { p_patient: patientId, p_national_id: id, p_mode: c.mode, p_detail: { piece_verifiee: true } });
  if (error) {
    if (error.message.includes("déjà rattaché")) {
      await supabase.rpc("log_registry_exchange", { p_patient: patientId, p_action: "rattachement", p_mode: c.mode, p_status: "conflit", p_national_id: id!.toUpperCase(), p_detail: { message: error.message }, p_error: null, p_ms: null });
    }
    err(patientId, error.message);
  }
  go(patientId, "registre=rattache");
}

/** Crée la personne au registre national (patient jamais enregistré), puis rattache le dossier. */
export async function publishRegistry(patientId: string) {
  await requireRole(["admin", "accueil", "medecin"]);
  const { supabase, p } = await loadPatient(patientId);
  if (p.national_id) err(patientId, "Ce dossier est déjà rattaché au registre national.");
  if (!p.birth_date || !p.sex) err(patientId, "La date de naissance et le sexe sont obligatoires pour créer l'identité nationale.");
  const c = await getConnector(supabase, "registre_patients");
  if (c.mode === "desactive") err(patientId, "Le raccordement au registre national est désactivé.");
  const a = c.mode === "api" ? await apiPublish(c, patientResource(p) as unknown as Record<string, unknown>) : simulatePublish(p);
  await logExchange(supabase, patientId, "publication", c.mode, a);
  if (a.status !== "ok") err(patientId, `Registre national : ${a.error ?? "création refusée"}`);
  const { error } = await supabase.rpc("link_national_id", { p_patient: patientId, p_national_id: a.candidates[0].national_id, p_mode: c.mode, p_detail: { cree_au_registre: true } });
  if (error) err(patientId, error.message);
  go(patientId, "registre=cree");
}

export async function unlinkNational(patientId: string) {
  await requireRole(["admin"]);
  const { supabase } = await loadPatient(patientId);
  const { error } = await supabase.rpc("link_national_id", { p_patient: patientId, p_national_id: null, p_mode: "manuel", p_detail: { motif: "détachement par l'administrateur" } });
  if (error) err(patientId, error.message);
  go(patientId, "registre=detache");
}

/** Dépose la synthèse du dossier (document IPS FHIR) dans le dossier patient partagé national. */
export async function sendToDpp(patientId: string) {
  const staff = await requireRole(["admin", "medecin", "infirmier"]);
  const supabase = await createClient();
  const { data: p } = await supabase.from("patients").select("id, first_name, last_name, sex, birth_date, phone, address, nin, national_id, file_number, updated_at, allergies").eq("id", patientId).maybeSingle();
  if (!p) err(patientId, "Dossier introuvable.");
  const c = await getConnector(supabase, "registre_patients");
  if (c.mode === "desactive") err(patientId, "Le connecteur du dossier partagé est désactivé.");
  const { data: clinic } = await supabase.from("clinics").select("id, name, address, phone, facility_code").eq("id", staff.clinic_id).single();
  const { data: adm } = await supabase.from("admissions").select("id").eq("patient_id", patientId).not("discharged_at", "is", null).order("discharged_at", { ascending: false }).limit(1).maybeSingle();
  const doc = await ipsBundle(supabase, p!, clinic!, "https://gravity-sante.vercel.app/api/fhir", staff.full_name);
  const body = JSON.stringify(doc);
  const sha = createHash("sha256").update(body).digest("hex");
  const a = c.mode === "api" ? await apiDppSend(c, doc as unknown as Record<string, unknown>) : simulateDppSend(p!.national_id, sha);
  await logAccess(patientId, "envoi_dpp");
  await createServiceClient().from("dpp_submissions").insert({ clinic_id: staff.clinic_id, patient_id: patientId, admission_id: adm?.id ?? null, mode: c.mode,
    status: a.status, reference: a.reference, error: a.error, payload_sha: sha, sent_by: staff.id });
  go(patientId, `dpp=${a.status}`);
}
