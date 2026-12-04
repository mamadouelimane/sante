"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getStaff, requireRole } from "@/lib/session";
import { str } from "@/lib/format";
import { INDICATORS } from "@/lib/dashboards";
import { contractScore, quarterValues, type Obj } from "@/lib/contracts";

const msg = (s: string) => encodeURIComponent(s);
const num = (v: FormDataEntryValue | null) => { const s = String(v ?? "").replace(/\s/g, "").replace(",", "."); return s === "" ? null : Number(s); };
const back = (id: string, e?: string): never => { revalidatePath(`/tableaux-de-bord/contrats/${id}`); redirect(`/tableaux-de-bord/contrats/${id}?${e ? `erreur=${msg(e)}` : "ok=1"}`); };

export async function createContract(f: FormData) {
  const s = await requireRole(["admin", "direction"]);
  const supabase = await createClient();
  const { data, error } = await supabase.from("service_contracts").insert({ clinic_id: s.clinic_id, department_id: String(f.get("department_id")), year: Number(f.get("year")) }).select("id").single();
  if (error) redirect(`/tableaux-de-bord/contrats?erreur=${msg(error.code === "23505" ? "Ce service a déjà un contrat pour cette année." : error.message)}`);
  redirect(`/tableaux-de-bord/contrats/${data!.id}`);
}
export async function addObjective(id: string, f: FormData) {
  const s = await requireRole(["admin", "direction"]);
  const supabase = await createClient();
  const key = str(f.get("indicator_key"));
  const ind = INDICATORS.find((i) => i.key === key);
  const { error } = await supabase.from("service_contract_objectives").insert({ clinic_id: s.clinic_id, contract_id: id, axis: String(f.get("axis")), label: str(f.get("label")) ?? ind?.label ?? "", indicator_key: ind ? key : null, unit: str(f.get("unit")), target: num(f.get("target")), lower_is_better: ind ? !!ind.lowerIsBetter : f.get("lower_is_better") === "on", cumulative: ind ? ["n", "fcfa"].includes(ind.fmt) : f.get("cumulative") === "on", weight: num(f.get("weight")) ?? 1, sort: 100 });
  if (error) back(id, error.message.includes("target") || error.message.includes("label") ? "Libellé et cible obligatoires." : error.message.split("\n")[0]);
  back(id);
}
export async function removeObjective(id: string, objective: string) {
  await requireRole(["admin", "direction"]);
  const supabase = await createClient();
  const { error } = await supabase.from("service_contract_objectives").delete().eq("id", objective);
  if (error) back(id, error.message.split("\n")[0]); back(id);
}
export async function saveMeans(id: string, f: FormData) {
  await requireRole(["admin", "direction"]);
  const supabase = await createClient();
  const { error } = await supabase.from("service_contracts").update({ means: str(f.get("means")) }).eq("id", id);
  if (error) back(id, error.message.split("\n")[0]); back(id);
}
export async function signContract(id: string) {
  await getStaff();
  const supabase = await createClient();
  const { error } = await supabase.rpc("sign_service_contract", { p_id: id });
  if (error) back(id, error.message); back(id);
}
export async function recordQuarter(id: string, objective: string, f: FormData) {
  await getStaff();
  const supabase = await createClient();
  for (const q of [1, 2, 3, 4]) {
    if (!f.has(`q${q}`)) continue;
    const { error } = await supabase.rpc("record_objective_quarter", { p_objective: objective, p_quarter: q, p_value: num(f.get(`q${q}`)) });
    if (error) back(id, error.message);
  }
  back(id);
}
export async function fillFromActivity(id: string) {
  await getStaff();
  const supabase = await createClient();
  const { data: c } = await supabase.from("service_contracts").select("department_id, year, service_contract_objectives(*)").eq("id", id).single();
  if (!c) back(id, "Contrat introuvable.");
  const { data: series } = await supabase.rpc("dashboard_series", { p_months: 24, p_dept: c!.department_id });
  const now = new Date(); const curQ = c!.year < now.getUTCFullYear() ? 5 : Math.ceil((now.getUTCMonth() + 1) / 3);
  let n = 0;
  for (const o of (c!.service_contract_objectives ?? []) as Obj[]) {
    if (!o.indicator_key) continue;
    const vals = quarterValues((series ?? []) as Record<string, unknown>[], o.indicator_key, c!.year, o.cumulative);
    for (const [i, v] of vals.entries()) {
      if (i + 1 >= curQ || v === null) continue; // trimestres échus seulement
      const { error } = await supabase.rpc("record_objective_quarter", { p_objective: o.id, p_quarter: i + 1, p_value: v });
      if (error) back(id, error.message);
      n++;
    }
  }
  redirect(`/tableaux-de-bord/contrats/${id}?calcul=${n}`);
}
export async function midyearReview(id: string, f: FormData) {
  await requireRole(["admin", "direction"]);
  const supabase = await createClient();
  const { error } = await supabase.from("service_contracts").update({ midyear_review: str(f.get("midyear_review")), midyear_at: new Date().toISOString() }).eq("id", id);
  if (error) back(id, error.message.split("\n")[0]); back(id);
}
export async function evaluateContract(id: string, f: FormData) {
  await requireRole(["admin", "direction"]);
  const supabase = await createClient();
  const { data: os } = await supabase.from("service_contract_objectives").select("*").eq("contract_id", id);
  const score = contractScore((os ?? []) as Obj[]);
  if (score === null) back(id, "Aucun objectif mesuré : renseignez les relevés avant l'évaluation.");
  const { error } = await supabase.from("service_contracts").update({ status: "evalue", final_score: score, final_comment: str(f.get("final_comment")) }).eq("id", id);
  if (error) back(id, error.message.split("\n")[0]); back(id);
}
