"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str, toInt } from "@/lib/format";
import { CLINICAL, ER_ROLES } from "@/lib/types";

const err = (m: string): never => redirect(`/urgences?erreur=${encodeURIComponent(m)}`);

/** Enregistre une arrivée aux urgences : patient connu, ou identité minimale (patient non identifié possible). */
export async function registerArrival(f: FormData) {
  const staff = await requireRole(ER_ROLES);
  const supabase = await createClient();
  let patient_id = str(f.get("patient_id"));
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
  const triage = toInt(f.get("triage"), 3);
  const complaint = str(f.get("complaint"));
  if (!complaint) err("Le motif de recours est obligatoire.");
  if (triage < 1 || triage > 5) err("Niveau de tri invalide.");
  const vitals: Record<string, number | string> = {};
  for (const k of ["ta", "fc", "fr", "spo2", "temp", "glasgow", "eva"]) {
    const v = str(f.get(k));
    if (v) vitals[k] = isNaN(Number(v.replace(",", "."))) ? v : Number(v.replace(",", "."));
  }
  const { error } = await supabase.from("er_visits").insert({
    clinic_id: staff.clinic_id, patient_id, triage, complaint, vitals, triaged_by: staff.id, box: str(f.get("box")),
  });
  if (error) err(error.message);
  revalidatePath("/urgences");
  redirect("/urgences?ok=arrivee");
}

export async function takeCharge(id: string) {
  const staff = await requireRole(CLINICAL);
  const supabase = await createClient();
  await supabase.from("er_visits").update({ status: "en_soins", doctor_id: staff.role === "medecin" ? staff.id : undefined }).eq("id", id).eq("status", "attente");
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
  await supabase.from("er_visits").update(patch).eq("id", id);
  revalidatePath("/urgences");
  redirect("/urgences?ok=maj");
}

export async function orientPatient(id: string, f: FormData) {
  await requireRole(ER_ROLES);
  const supabase = await createClient();
  const orientation = str(f.get("orientation"));
  if (!orientation) err("Choisissez l'orientation.");
  const { data: v } = await supabase.from("er_visits").select("patient_id, complaint").eq("id", id).single();
  if (orientation === "hospitalisation") {
    redirect(`/admissions/nouvelle?patient=${v!.patient_id}&er=${id}&motif=${encodeURIComponent(v!.complaint)}`);
  }
  await supabase.from("er_visits").update({ status: "sorti", orientation, notes: str(f.get("notes")) ?? undefined }).eq("id", id);
  revalidatePath("/urgences");
  redirect("/urgences?ok=sorti");
}
