"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";

const SAMU = ["admin", "medecin", "infirmier", "accueil"] as const;
const enc = encodeURIComponent;
const num = (v: FormDataEntryValue | null) => { const x = parseFloat(String(v ?? "").replace(",", ".")); return Number.isFinite(x) ? x : null; };
const int = (v: FormDataEntryValue | null) => { const x = parseInt(String(v ?? ""), 10); return Number.isFinite(x) ? x : null; };
const back = (id: string, q: string): never => { revalidatePath("/samu"); redirect(`/samu/appel/${id}?${q}`); };

export async function takeCall(f: FormData) {
  await requireRole([...SAMU]);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("take_call", {
    p_caller_name: str(f.get("caller_name")), p_caller_phone: str(f.get("caller_phone")), p_address: String(f.get("address") ?? ""),
    p_lat: num(f.get("lat")), p_lng: num(f.get("lng")), p_complaint: String(f.get("complaint") ?? ""), p_victims: int(f.get("victims")) ?? 1,
    p_patient_name: str(f.get("patient_name")), p_age: int(f.get("age")), p_sex: str(f.get("sex")),
  });
  if (error) redirect("/samu/appel/nouveau?erreur=" + enc(error.message.includes("check") ? "Adresse et motif d'appel obligatoires." : error.message));
  revalidatePath("/samu");
  redirect(`/samu/appel/${data}?ok=pris`);
}

export async function regulate(id: string, f: FormData) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("regulate_call", { p_call: id, p_priority: String(f.get("priority") ?? ""), p_decision: String(f.get("decision") ?? ""), p_advice: str(f.get("advice")) });
  back(id, error ? "erreur=" + enc(error.message) : "ok=regule");
}

export async function dispatch(id: string, reflex: boolean, f: FormData) {
  await requireRole([...SAMU]);
  const amb = String(f.get("ambulance_id") ?? "");
  if (!amb) back(id, "erreur=" + enc("Choisissez une ambulance disponible."));
  const supabase = await createClient();
  const { error } = await supabase.rpc(reflex ? "reflex_dispatch" : "dispatch_ambulance", { p_call: id, p_ambulance: amb });
  back(id, error ? "erreur=" + enc(error.message) : "ok=engage");
}

export async function reassignVehicle(id: string, previous: string, form: FormData) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const { error } = await (await createClient()).rpc("reassign_samu_vehicle", {
    p_call: id, p_previous: previous, p_replacement: str(form.get("replacement")), p_reason: str(form.get("reason")),
  });
  revalidatePath("/samu/ambulances");
  revalidatePath("/samu/disponibilite");
  back(id, error ? "erreur=" + enc(error.message) : "ok=reaffecte");
}

export async function updateTransportEta(id: string, form: FormData) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const { error } = await (await createClient()).rpc("set_samu_transport_eta", {
    p_call: id, p_minutes: int(form.get("remaining_minutes")),
  });
  back(id, error ? "erreur=" + enc(error.message) : "ok=eta");
}

export async function step(id: string, s: "sur_place" | "transport" | "clos" | "annule", f: FormData) {
  await requireRole([...SAMU]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("call_step", { p_call: id, p_step: s, p_outcome: str(f.get("outcome")), p_notes: str(f.get("notes")) });
  back(id, error ? "erreur=" + enc(error.message) : "ok=" + s);
}

export async function arrive(id: string, f: FormData) {
  await requireRole([...SAMU]);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("call_arrive", { p_call: id, p_triage: int(f.get("triage")) ?? 3, p_patient: str(f.get("patient_id")) });
  if (error) back(id, "erreur=" + enc(error.message));
  revalidatePath("/urgences");
  redirect(`/samu/appel/${id}?ok=arrive&er=${data}`);
}

export async function saveAmbulance(f: FormData) {
  await requireRole(["admin", "medecin", "infirmier", "accueil", "technique"]);
  const supabase = await createClient();
  const id = str(f.get("id"));
  const { error } = await supabase.rpc("save_ambulance", {
    p_id: id, p_call_sign: str(f.get("call_sign")), p_plate: str(f.get("plate")), p_kind: str(f.get("kind")), p_crew: str(f.get("crew")),
    p_status: str(f.get("status")), p_active: f.get("active") === null ? null : f.get("active") === "1",
  });
  revalidatePath("/samu");
  redirect(`/samu/ambulances?${error ? "erreur=" + enc(error.message.includes("check") ? "Indicatif de 2 à 20 caractères." : error.message) : "ok=1"}`);
}

/** Position envoyée par le téléphone de l'équipage (géolocalisation du navigateur). */
export async function sendPosition(ambulanceId: string, back: string, f: FormData) {
  await requireRole([...SAMU]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("ambulance_position", { p_ambulance: ambulanceId, p_lat: num(f.get("lat")), p_lng: num(f.get("lng")) });
  revalidatePath("/samu");
  redirect(`${back}${back.includes("?") ? "&" : "?"}${error ? "erreur=" + enc(error.message) : "ok=position"}`);
}

/** Pré-alerte d'une filière temps-dépendante (AVC, coronarien, traumatisé, sepsis, enfant) : elle s'ouvre à l'arrivée. */
export async function prealert(id: string, f: FormData) {
  await requireRole([...SAMU]);
  const supabase = await createClient();
  const onset = str(f.get("onset_at"));
  const eta = str(f.get("eta_minutes"));
  const { error } = await supabase.rpc("samu_send_prealert", {
    p_call: id, p_kind: str(f.get("kind")), p_onset: onset ? new Date(`${onset}:00Z`).toISOString() : null,
    p_eta_minutes: eta === null ? null : Number(eta), p_needs: str(f.get("needs")),
  });
  if (error) back(id, `erreur=${enc(error.message)}`);
  back(id, "ok=prealerte");
}

