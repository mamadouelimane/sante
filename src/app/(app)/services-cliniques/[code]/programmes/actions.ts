"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";
import type { Followup, Pathway } from "@/lib/care-programs";
import { loadPrograms } from "@/lib/care-programs-store";

const dec = (v: FormDataEntryValue | null) => { const s = String(v ?? "").trim().replace(",", "."); if (s === "") return null; const n = Number(s); return Number.isFinite(n) ? n : NaN; };
const go = (path: string, error: { message: string } | null, ok: string): never => {
  if (error) redirect(`${path}?erreur=${encodeURIComponent(error.message)}`);
  revalidatePath(path); redirect(`${path}?ok=${ok}`);
};
const pathOf = (code: string, key: string) => `/services-cliniques/${code}/programmes/${key}`;
async function program<T extends "suivi" | "parcours">(key: string, kind: T) {
  const p = (await loadPrograms(await createClient())).all[key];
  if (!p || p.kind !== kind) throw new Error("Programme inconnu");
  return p as unknown as T extends "suivi" ? Followup : Pathway;
}
async function patientId(f: FormData, path: string) {
  const file = str(f.get("file_number"));
  const { data } = file ? await (await createClient()).from("patients").select("id").eq("file_number", file).maybeSingle() : { data: null };
  if (!data) go(path, { message: "Dossier patient introuvable : vérifiez le numéro." }, "");
  return data!.id as string;
}

/** Mettre un patient sous suivi, avec ses cibles. */
export async function startFollowup(code: string, key: string, f: FormData) {
  await requireRole(["admin", "medecin"]);
  const p = await program(key, "suivi"); const path = pathOf(code, key);
  const pid = await patientId(f, path);
  const targets: Record<string, number> = {};
  for (const m of p.metrics) { const v = dec(f.get(`t_${m.key}`)); if (Number.isNaN(v)) go(path, { message: `Cible « ${m.label} » illisible.` }, ""); if (v != null) targets[m.key] = v!; }
  if (!Object.keys(targets).length) go(path, { message: "Fixez au moins une cible pour ce patient." }, "");
  const { error } = await (await createClient()).from("care_followups").insert({ patient_id: pid, program: key, targets, treatment: str(f.get("treatment")), follow_months: Number(f.get("follow_months")) || p.months });
  go(path, error && { message: error.message.includes("care_followups_active") ? "Ce patient est déjà suivi dans ce programme." : error.message }, "suivi");
}

export async function addMeasure(code: string, key: string, followupId: string, f: FormData) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const p = await program(key, "suivi"); const path = pathOf(code, key);
  const values: Record<string, number> = {};
  for (const m of p.metrics) { const v = dec(f.get(`m_${m.key}`)); if (Number.isNaN(v)) go(path, { message: `Valeur « ${m.label} » illisible.` }, ""); if (v != null) values[m.key] = v!; }
  if (!Object.keys(values).length) go(path, { message: "Saisissez au moins une mesure." }, "");
  const { error } = await (await createClient()).from("care_measures").insert({ followup_id: followupId, values, measured_on: str(f.get("measured_on")) ?? undefined, note: str(f.get("note")) });
  go(path, error && { message: error.message.includes("check") ? "La date de mesure ne peut pas être dans le futur." : error.message }, "mesure");
}

export async function closeFollowup(code: string, key: string, followupId: string, f: FormData) {
  await requireRole(["admin", "medecin"]);
  const { error } = await (await createClient()).from("care_followups").update({ active: false, closed_reason: str(f.get("reason")) ?? "Suivi clos" }).eq("id", followupId);
  go(pathOf(code, key), error, "clos");
}

/** Parcours : inscription, intervention, résultat. */
export async function addProcedure(code: string, key: string, f: FormData) {
  await requireRole(["admin", "medecin"]);
  const p = await program(key, "parcours"); const path = pathOf(code, key);
  const pid = await patientId(f, path);
  const pre = dec(f.get("pre_value"));
  if (Number.isNaN(pre)) go(path, { message: "Valeur avant l'intervention illisible." }, "");
  const side = str(f.get("side")); const tech = str(f.get("technique"));
  if (p.sides && !(side && side in p.sides)) go(path, { message: "Précisez le côté." }, "");
  const { error } = await (await createClient()).from("care_procedures").insert({ patient_id: pid, program: key, side, technique: tech && tech in p.techniques ? tech : null, pre_value: pre, notes: str(f.get("notes")) });
  go(path, error, "inscrit");
}

export async function recordProcedure(code: string, key: string, id: string, f: FormData) {
  const staff = await requireRole(["admin", "medecin"]);
  const p = await program(key, "parcours"); const path = pathOf(code, key);
  const supabase = await createClient();
  const step = String(f.get("step") ?? "");
  if (step === "annuler") { const { error } = await supabase.from("care_procedures").update({ status: "annule" }).eq("id", id); go(path, error, "annule"); }
  if (step === "intervention") {
    const comps = f.getAll("complications").map(String).filter((c) => c in p.complications);
    const tech = str(f.get("technique"));
    const { error } = await supabase.from("care_procedures").update({ procedure_on: str(f.get("procedure_on")), technique: tech && tech in p.techniques ? tech : null, complications: comps, operator_id: staff.id, status: "realise" }).eq("id", id);
    go(path, error && { message: error.message.includes("check") ? "Date de l'intervention invalide." : error.message }, "realise");
  }
  const comps = f.getAll("complications").map(String).filter((c) => c in p.complications);
  const choice = str(f.get("outcome_choice")); const value = dec(f.get("outcome_value"));
  if (Number.isNaN(value)) go(path, { message: "Résultat illisible." }, "");
  if (p.outcome.choices ? !(choice && p.outcome.choices.some((c) => c.value === choice)) : value == null) go(path, { message: `Indiquez le résultat : ${p.outcome.label.toLowerCase()}.` }, "");
  const upd: Record<string, unknown> = { outcome_on: str(f.get("outcome_on")), outcome_choice: p.outcome.choices ? choice : null, outcome_value: p.outcome.choices ? null : value, status: "resultat" };
  if (comps.length) {
    const { data } = await supabase.from("care_procedures").select("complications").eq("id", id).maybeSingle();
    upd.complications = [...new Set([...((data?.complications as string[]) ?? []), ...comps])];
  }
  const { error } = await supabase.from("care_procedures").update(upd).eq("id", id);
  go(path, error && { message: error.message.includes("check") ? "Date du résultat : après l'intervention." : error.message }, "resultat");
}
