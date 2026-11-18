"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str, toInt } from "@/lib/format";
import { IDSR_EDIT, IDSR_TRANSMIT } from "@/lib/idsr";

const enc = encodeURIComponent;
const CLASS = ["suspect", "probable", "confirme", "ecarte"];
const OUT = ["en_cours", "gueri", "decede", "transfere", "perdu_de_vue"];
const VAC = ["vaccine", "non_vaccine", "inconnu"];

/** Déclaration manuelle d'un cas (le patient est retrouvé par son numéro de dossier). */
export async function declareCase(f: FormData) {
  const staff = await requireRole(IDSR_EDIT);
  const supabase = await createClient();
  const fileNumber = str(f.get("file_number"));
  const { data: p } = fileNumber ? await supabase.from("patients").select("id").eq("file_number", fileNumber).maybeSingle() : { data: null };
  if (!p) redirect(`/surveillance/declarer?erreur=${enc("Aucun patient avec ce numéro de dossier.")}`);
  const classification = str(f.get("classification")) ?? "suspect";
  const { data, error } = await supabase.from("idsr_cases").insert({
    clinic_id: staff.clinic_id, patient_id: p.id, disease_code: str(f.get("disease_code")),
    onset_date: str(f.get("onset_date")), classification: CLASS.includes(classification) ? classification : "suspect",
    exposure: str(f.get("exposure")), sample_taken: f.get("sample_taken") === "1", sample_date: str(f.get("sample_date")),
    vaccination: VAC.includes(String(f.get("vaccination"))) ? String(f.get("vaccination")) : "inconnu",
  }).select("id").single();
  if (error) redirect(`/surveillance/declarer?erreur=${enc(error.message)}`);
  revalidatePath("/surveillance");
  redirect(`/surveillance/${data.id}?ok=declare`);
}

/** Suivi du cas : classification, prélèvement, résultat, vaccination, issue. */
export async function updateCase(id: string, f: FormData) {
  await requireRole([...IDSR_EDIT, "labo"]);
  const supabase = await createClient();
  const c = String(f.get("classification")), o = String(f.get("outcome")), v = String(f.get("vaccination"));
  const doses = str(f.get("vaccine_doses"));
  const { error } = await supabase.from("idsr_cases").update({
    classification: CLASS.includes(c) ? c : "suspect", outcome: OUT.includes(o) ? o : "en_cours",
    vaccination: VAC.includes(v) ? v : "inconnu", vaccine_doses: doses === null ? null : Math.max(0, Math.min(10, toInt(doses))),
    sample_taken: f.get("sample_taken") === "1", sample_date: str(f.get("sample_date")), lab_result: str(f.get("lab_result")),
    outcome_date: str(f.get("outcome_date")), exposure: str(f.get("exposure")), onset_date: str(f.get("onset_date")) ?? undefined,
  }).eq("id", id);
  if (error) redirect(`/surveillance/${id}?erreur=${enc(error.message)}`);
  revalidatePath(`/surveillance/${id}`);
  redirect(`/surveillance/${id}?ok=maj`);
}

export async function transmitCase(id: string, f: FormData) {
  await requireRole(IDSR_TRANSMIT);
  const supabase = await createClient();
  const { error } = await supabase.rpc("transmit_idsr_case", { p_case: id, p_reference: str(f.get("reference")) ?? "" });
  if (error) redirect(`/surveillance/${id}?erreur=${enc(error.message)}`);
  revalidatePath("/surveillance");
  redirect(`/surveillance/${id}?ok=transmis`);
}

export async function submitWeek(f: FormData) {
  await requireRole(IDSR_TRANSMIT);
  const supabase = await createClient();
  const year = toInt(f.get("year")), week = toInt(f.get("week"));
  const back = `/surveillance/semaine?annee=${year}&semaine=${week}`;
  const { error } = await supabase.rpc("submit_idsr_week", { p_year: year, p_week: week, p_comment: str(f.get("comment")) ?? "" });
  if (error) redirect(`${back}&erreur=${enc(error.message)}`);
  revalidatePath("/surveillance/semaine");
  redirect(`${back}&ok=1`);
}
