"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str, toInt } from "@/lib/format";

const enc = encodeURIComponent;
const ROLES = ["admin", "medecin", "infirmier"] as const;
const done = (ok: string, anchor = "") => { revalidatePath("/bloc/ambulatoire"); redirect(`/bloc/ambulatoire?ok=${ok}${anchor}`); };
const fail = (m: string, anchor = "") => redirect(`/bloc/ambulatoire?erreur=${enc(m)}${anchor}`);

export async function addDayCase(f: FormData) {
  const staff = await requireRole([...ROLES]);
  const id = str(f.get("surgery_id"));
  if (!id) fail("Choisissez une intervention du programme.");
  const { error } = await (await createClient()).from("day_surgery_cases").insert({ surgery_id: id, clinic_id: staff.clinic_id });
  if (error) fail(error.code === "23505" ? "Intervention déjà en ambulatoire." : error.message);
  done("ajoutee");
}

export async function preCall(surgery: string, f: FormData) {
  const staff = await requireRole([...ROLES]);
  const reached = f.get("reached") === "1";
  const { error } = await (await createClient()).from("day_surgery_cases").update({ pre_call_at: new Date().toISOString(), pre_call_by: staff.id, pre_call_reached: reached,
    pre_call_checks: reached ? f.getAll("check").map(String) : [], pre_call_notes: str(f.get("notes")) }).eq("surgery_id", surgery);
  if (error) fail(error.message, `#a-${surgery}`);
  done("appel_veille");
}

export async function dischargeHome(surgery: string, f: FormData) {
  await requireRole([...ROLES]);
  const v = (k: string) => toInt(f.get(k)) ?? -1;
  const { error } = await (await createClient()).rpc("day_surgery_discharge", { p_surgery: surgery, p_vitals: v("vitals"), p_activity: v("activity"), p_nausea: v("nausea"),
    p_pain: v("pain"), p_bleeding: v("bleeding"), p_escort: str(f.get("escort")) ?? "", p_escort_phone: str(f.get("escort_phone")) ?? "" });
  if (error) fail(error.message, `#a-${surgery}`);
  done("sortie");
}

export async function postCall(surgery: string, f: FormData) {
  const staff = await requireRole([...ROLES]);
  const reached = f.get("reached") === "1";
  const action = str(f.get("action")) ?? "aucune";
  const issues = reached ? f.getAll("issue").map(String) : [];
  if (reached && issues.length && action === "aucune") fail("Un problème est signalé : indiquez la suite donnée (conseil, consultation, retour aux urgences…).", `#a-${surgery}`);
  const { error } = await (await createClient()).from("day_surgery_cases").update({ post_call_at: new Date().toISOString(), post_call_by: staff.id, post_call_reached: reached,
    post_pain: reached ? toInt(f.get("pain")) : null, post_issues: issues, post_action: reached ? action : null, post_notes: str(f.get("notes")) }).eq("surgery_id", surgery);
  if (error) fail(error.message, `#a-${surgery}`);
  done("appel_lendemain");
}
