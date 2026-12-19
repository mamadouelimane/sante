"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str, toInt } from "@/lib/format";
import { CLINICAL, ER_ROLES } from "@/lib/types";
import { ER_DEPARTURE, ER_ORIENT } from "@/lib/labels";
import { erScores, isChild, readVitals, type ErVitals } from "@/lib/er-scores";

/** Enregistre un relevé de constantes (historique du patient, courbes) ; sans effet si le rôle ne saisit pas de constantes. */
async function recordVitals(supabase: Awaited<ReturnType<typeof createClient>>, clinicId: string, staffId: string, patientId: string, erId: string, v: ErVitals, news: number | null) {
  if (![v.sys, v.hr, v.rr, v.spo2, v.temp, v.gcs].some((x) => x !== null && x !== undefined)) return;
  await supabase.from("vitals").insert({ clinic_id: clinicId, patient_id: patientId, er_visit_id: erId, taken_by: staffId, sys: v.sys, dia: v.dia, hr: v.hr, rr: v.rr,
    spo2: v.spo2, temp: v.temp, o2: v.o2, consciousness: v.avpu ?? "A", pain: v.pain, gcs: v.gcs, news2: news });
}

const err = (m: string): never => redirect(`/urgences?erreur=${encodeURIComponent(m)}`);

export async function updateBoardingPlan(id: string, version: string | null, form: FormData) {
  await requireRole(CLINICAL);
  const { error } = await (await createClient()).rpc("save_er_boarding_plan", {
    p_visit: id, p_version: version, p_assigned: str(form.get("assigned")), p_block: str(form.get("block")),
    p_surveillance: str(form.get("surveillance")), p_minutes: Number(form.get("minutes")),
  });
  redirect(`/urgences/${id}?${error ? `erreur=${encodeURIComponent(error.message)}` : "ok=aval"}#attente-lit`);
}

export async function requestWardTransport(visit: string, form: FormData) {
  await requireRole(CLINICAL);
  const { error } = await (await createClient()).rpc("request_er_porter", {
    p_visit: visit, p_mode: str(form.get("mode")), p_priority: str(form.get("priority")),
    p_isolation: form.get("isolation") === "on", p_oxygen: form.get("oxygen") === "on",
  });
  revalidatePath("/brancardage");
  redirect(`/urgences/${visit}?${error ? `erreur=${encodeURIComponent(error.message)}` : "ok=transport"}#transport`);
}

/** Enregistre une arrivée aux urgences : patient connu, ou identité minimale (patient non identifié possible). */
export async function registerArrival(f: FormData) {
  const staff = await requireRole(ER_ROLES);
  const supabase = await createClient();
  let patient_id = str(f.get("patient_id"));
  const triage = toInt(f.get("triage"), 3);
  const complaint = str(f.get("complaint"));
  if (!complaint) err("Le motif de recours est obligatoire.");
  if (triage < 1 || triage > 5) err("Niveau de tri invalide.");
  if (!patient_id) {
    const last = str(f.get("last_name")) ?? "INCONNU";
    const first = str(f.get("first_name")) ?? `X ${new Date().toISOString().slice(11, 16)}`;
    const sex = str(f.get("sex"));
    const { data, error } = await supabase.from("patients").insert({
      clinic_id: staff.clinic_id, created_by: staff.id, file_number: "", first_name: first, last_name: last,
      sex: sex === "F" || sex === "M" ? sex : null, phone: str(f.get("phone")),
    }).select("id").single();
    if (error) err(error.message);
    patient_id = data!.id;
  }
  const { data: open } = await supabase.from("er_visits").select("id").eq("patient_id", patient_id!).neq("status", "sorti").maybeSingle();
  if (open) err("Ce patient est déjà aux urgences.");
  const v = readVitals(f);
  const { data: pt } = await supabase.from("patients").select("birth_date").eq("id", patient_id!).maybeSingle();
  const sc = erScores(v, { child: isChild(pt?.birth_date) });
  const vitals = Object.fromEntries(Object.entries(v).filter(([, x]) => x !== null && x !== undefined && x !== false));
  const { data: er, error } = await supabase.from("er_visits").insert({
    clinic_id: staff.clinic_id, patient_id, triage, complaint, vitals, triaged_by: staff.id, box: str(f.get("box")),
    news2: sc.news2, gcs: sc.gcs, suggested_triage: sc.suggested,
  }).select("id").single();
  if (error) err(error.message);
  await recordVitals(supabase, staff.clinic_id, staff.id, patient_id!, er!.id, v, sc.news2);
  revalidatePath("/urgences");
  // sous-triage : les constantes suggèrent un niveau plus urgent que celui choisi
  if (sc.suggested && triage > sc.suggested) redirect(`/urgences?ok=arrivee&soustri=${sc.suggested}&motifs=${encodeURIComponent(sc.reasons.join(", "))}`);
  redirect("/urgences?ok=arrivee");
}

export async function takeCharge(id: string) {
  const staff = await requireRole(CLINICAL);
  const supabase = await createClient();
  const { data, error } = await supabase.from("er_visits").update({ status: "en_soins", doctor_id: staff.role === "medecin" ? staff.id : undefined })
    .eq("id", id).eq("status", "attente").select("id").maybeSingle();
  if (error || !data) err(error?.message ?? "Le passage n’est plus en attente.");
  revalidatePath("/urgences");
  redirect("/urgences");
}

export async function updateEr(id: string, f: FormData) {
  await requireRole(CLINICAL);
  const supabase = await createClient();
  const triage = toInt(f.get("triage"), 0);
  const patch: Record<string, unknown> = { notes: str(f.get("notes")), box: str(f.get("box")) };
  if (triage >= 1 && triage <= 5) patch.triage = triage;
  if (f.get("observation") === "1") patch.status = "observation";
  const { data, error } = await supabase.from("er_visits").update(patch).eq("id", id)
    .neq("status", "sorti").select("id").maybeSingle();
  if (error || !data) err(error?.message ?? "Ce passage est déjà clôturé.");
  revalidatePath("/urgences");
  redirect("/urgences?ok=maj");
}

export async function orientPatient(id: string, f: FormData) {
  const staff = await requireRole(CLINICAL);
  const supabase = await createClient();
  const orientation = str(f.get("orientation"));
  if (!orientation) err("Choisissez l'orientation.");
  const departure = orientation && Object.hasOwn(ER_DEPARTURE, orientation) ? orientation : null;
  if (departure) {
    const reason = str(f.get("notes"));
    if (!reason || reason.length < 3 || reason.length > 500) err("Renseignez les circonstances du départ (3 à 500 caractères).");
    const { data, error } = await supabase.from("er_visits").update({
      status: "sorti", orientation: "parti_sans_soins", departure_kind: departure, departure_note: reason,
    }).eq("id", id).neq("status", "sorti").select("id").maybeSingle();
    if (error || !data) err("Départ non enregistré. Vérifiez si le patient a été évalué et si le passage est ouvert.");
    revalidatePath("/urgences");
    redirect("/urgences?ok=sorti");
  }
  if (!orientation || !Object.hasOwn(ER_ORIENT, orientation)) err("Orientation invalide.");
  const { data: v } = await supabase.from("er_visits").select("patient_id, complaint, decision_at")
    .eq("id", id).neq("status", "sorti").not("seen_at", "is", null).maybeSingle();
  if (!v) err("Évaluez le patient avant de l’orienter et vérifiez que le passage est encore ouvert.");
  if (orientation === "hospitalisation") {
    if (!v!.decision_at) {
      const { data, error } = await supabase.from("er_visits").update({ decision_at: new Date().toISOString() })
        .eq("id", id).neq("status", "sorti").is("decision_at", null).select("id").maybeSingle();
      if (error || !data) err(error?.message ?? "L’état du passage a changé. Rechargez le tableau.");
    }
    redirect(`/admissions/nouvelle?patient=${v!.patient_id}&er=${id}&motif=${encodeURIComponent(v!.complaint)}`);
  }
  const destination = str(f.get("destination"));
  const facility = str(f.get("facility_id"));
  if (orientation === "transfert" && !facility && (!destination || destination.length < 3 || destination.length > 200)) {
    err("Indiquez la destination du transfert (3 à 200 caractères).");
  }
  if (orientation === "transfert") {
    const { data, error } = await supabase.from("external_transfers").insert({
      er_visit_id: id, clinic_id: staff.clinic_id, patient_id: v!.patient_id,
      facility_id: facility, facility_name: facility ? null : destination, reason: v!.complaint,
    }).select("id").single();
    if (error || !data) err(error?.code === "23505" ? "Un transfert est déjà en cours pour ce passage." : error?.message ?? "Transfert non enregistré.");
    redirect(`/lits/transferts-externes/${data!.id}`);
  }
  const { data, error } = await supabase.from("er_visits").update({ status: "sorti", orientation })
    .eq("id", id).neq("status", "sorti").select("id").maybeSingle();
  if (error || !data) err(error?.message ?? "Ce passage est déjà clôturé.");
  revalidatePath("/urgences");
  redirect("/urgences?ok=sorti");
}

/** Réévaluation : nouvelles constantes, scores recalculés, alerte si l'état s'aggrave. */
export async function reevaluate(id: string, f: FormData) {
  const staff = await requireRole(CLINICAL);
  const supabase = await createClient();
  const { data: er } = await supabase.from("er_visits").select("patient_id, triage, news2, patient:patients(birth_date)").eq("id", id).single();
  if (!er) err("Passage introuvable.");
  const v = readVitals(f);
  if (![v.sys, v.hr, v.rr, v.spo2, v.temp, v.gcs].some((x) => x !== null && x !== undefined)) err("Saisissez au moins une constante.");
  const sc = erScores(v, { child: isChild((er!.patient as unknown as { birth_date: string | null } | null)?.birth_date) });
  const vitals = Object.fromEntries(Object.entries(v).filter(([, x]) => x !== null && x !== undefined && x !== false));
  const { data: saved, error } = await supabase.from("er_visits").update({ vitals, news2: sc.news2, gcs: sc.gcs, suggested_triage: sc.suggested, reevaluated_at: new Date().toISOString() }).eq("id", id).neq("status", "sorti").select("id").maybeSingle();
  if (error || !saved) err("Réévaluation non enregistrée. Vérifiez que le passage est toujours ouvert.");
  await recordVitals(supabase, staff.clinic_id, staff.id, er!.patient_id, id, v, sc.news2);
  revalidatePath("/urgences");
  const worse = sc.suggested && sc.suggested < er!.triage;
  redirect(worse ? `/urgences?ok=reevalue&soustri=${sc.suggested}&motifs=${encodeURIComponent(sc.reasons.join(", "))}` : "/urgences?ok=reevalue");
}

export async function confirmPrealert(id: string, revision: string, form: FormData) {
  await requireRole(CLINICAL);
  const db = await createClient();
  const { error } = await db.rpc("confirm_er_prealert_transmission", {
    p_id: id, p_revision: revision, p_destination: str(form.get("destination")),
  });
  if (error) err(error.message);
  redirect("/urgences?ok=prealerte");
}

export async function receiveAmbulancePatient(visit: string) {
  await requireRole(CLINICAL);
  const db = await createClient();
  const { data: call, error: lookupError } = await db.from("emergency_calls").select("id")
    .eq("er_visit_id", visit).eq("status", "arrive").maybeSingle();
  if (lookupError || !call) redirect(`/urgences/${visit}?erreur=${encodeURIComponent("Appel SAMU lié introuvable.")}`);
  const { error } = await db.rpc("confirm_ambulance_handover", { p_call: call.id });
  revalidatePath(`/samu/appel/${call.id}`);
  revalidatePath("/samu/ambulances");
  redirect(`/urgences/${visit}?${error ? `erreur=${encodeURIComponent(error.message)}` : "ok=remise"}#remise-ambulance`);
}

export async function confirmWardArrival(admissionId: string) {
  await requireRole(CLINICAL);
  const db = await createClient();
  const { error } = await db.rpc("confirm_er_ward_arrival", { p_admission: admissionId });
  revalidatePath("/urgences");
  redirect(`/admissions/${admissionId}?${error ? `erreur=${encodeURIComponent(error.message)}` : "ok=arrivee_unite"}`);
}

export async function verifyEmergencyIdentity(id: string, form: FormData) {
  await requireRole(ER_ROLES);
  const db = await createClient();
  const { error } = await db.rpc("verify_er_identity", {
    p_visit: id, p_first: str(form.get("first")), p_last: str(form.get("last")),
    p_birth: str(form.get("birth")), p_nin: str(form.get("nin")), p_proof: str(form.get("proof")),
  });
  revalidatePath("/urgences");
  redirect(`/urgences/${id}?${error ? `erreur=${encodeURIComponent(error.message)}` : "ok=identite"}`);
}
