"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getStaff, requireRole } from "@/lib/session";
import { str, toInt, todayISO } from "@/lib/format";
import { HR } from "@/lib/types";

const msg = (s: string) => encodeURIComponent(s);
const date = (v: FormDataEntryValue | null) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v ?? "")) ? String(v) : null);
const pick = (v: FormDataEntryValue | null, list: string[], d: string) => (list.includes(String(v)) ? String(v) : d);

function employeeFields(f: FormData) {
  const parts = String(f.get("tax_parts") ?? "").replace(",", ".");
  return {
    first_name: str(f.get("first_name")), last_name: str(f.get("last_name")),
    sex: pick(f.get("sex"), ["M", "F"], "") || null, birth_date: date(f.get("birth_date")),
    phone: str(f.get("phone")), email: str(f.get("email")), address: str(f.get("address")),
    job_title: str(f.get("job_title")), category: str(f.get("category")), is_cadre: f.get("is_cadre") === "1",
    department_id: str(f.get("department_id")), profile_id: str(f.get("profile_id")),
    contract_type: pick(f.get("contract_type"), ["cdi", "cdd", "stage", "vacataire", "fonctionnaire", "prestataire"], "cdi"),
    hire_date: date(f.get("hire_date")) ?? todayISO(), contract_end: date(f.get("contract_end")),
    base_salary: Math.max(0, toInt(f.get("base_salary"))), housing_allowance: Math.max(0, toInt(f.get("housing_allowance"))),
    transport_allowance: Math.max(0, toInt(f.get("transport_allowance"))), responsibility_allowance: Math.max(0, toInt(f.get("responsibility_allowance"))),
    marital_status: pick(f.get("marital_status"), ["celibataire", "marie", "divorce", "veuf"], "celibataire"),
    children: Math.min(20, Math.max(0, toInt(f.get("children")))),
    tax_parts: parts && !isNaN(Number(parts)) ? Math.min(5, Math.max(1, Number(parts))) : null,
    payment_method: pick(f.get("payment_method"), ["virement", "especes", "wave", "orange_money"], "virement"),
    payment_phone: str(f.get("payment_phone")), ipres_number: str(f.get("ipres_number")), css_number: str(f.get("css_number")),
  };
}

export async function createEmployee(f: FormData) {
  const staff = await requireRole(HR);
  const supabase = await createClient();
  const v = employeeFields(f);
  if (!v.first_name || !v.last_name || !v.job_title) redirect(`/rh/personnel/nouveau?erreur=${msg("Prénom, nom et fonction sont obligatoires.")}`);
  const { data, error } = await supabase.from("employees").insert({ ...v, tax_parts: v.tax_parts ?? undefined, clinic_id: staff.clinic_id }).select("id").single();
  if (error) redirect(`/rh/personnel/nouveau?erreur=${msg(error.message.includes("employees_profile_idx") ? "Ce compte utilisateur est déjà rattaché à un agent." : error.message)}`);
  redirect(`/rh/personnel/${data!.id}?ok=cree`);
}

export async function updateEmployee(id: string, f: FormData) {
  await requireRole(HR);
  const supabase = await createClient();
  const v = employeeFields(f);
  if (!v.first_name || !v.last_name || !v.job_title) redirect(`/rh/personnel/${id}/modifier?erreur=${msg("Prénom, nom et fonction sont obligatoires.")}`);
  const { error } = await supabase.from("employees").update({ ...v, tax_parts: v.tax_parts ?? undefined }).eq("id", id);
  if (error) redirect(`/rh/personnel/${id}/modifier?erreur=${msg(error.message.includes("employees_profile_idx") ? "Ce compte utilisateur est déjà rattaché à un agent." : error.message)}`);
  redirect(`/rh/personnel/${id}?ok=maj`);
}

export async function setEmployeeStatus(id: string, f: FormData) {
  await requireRole(HR);
  const supabase = await createClient();
  const status = pick(f.get("status"), ["actif", "suspendu", "sorti"], "actif");
  const { error } = await supabase.from("employees").update({
    status, exit_date: status === "sorti" ? date(f.get("exit_date")) ?? todayISO() : null, exit_reason: status === "sorti" ? str(f.get("exit_reason")) : null,
  }).eq("id", id);
  if (error) redirect(`/rh/personnel/${id}?erreur=${msg(error.message)}`);
  redirect(`/rh/personnel/${id}?ok=statut`);
}

/** Saisie d'une absence par les RH (approuvée d'office) ou demande d'un agent pour lui-même. */
export async function requestLeave(f: FormData) {
  const staff = await getStaff();
  const supabase = await createClient();
  const hr = HR.includes(staff.role);
  const back = String(f.get("back") ?? "/mon-espace");
  const kind = pick(f.get("kind"), ["annuel", "maladie", "maternite", "paternite", "exceptionnel", "sans_solde"], "");
  const from = date(f.get("start_date")), to = date(f.get("end_date"));
  if (!kind || !from || !to || to < from) redirect(`${back}?erreur=${msg("Indiquez le type et des dates valides.")}`);
  let employee = str(f.get("employee_id"));
  if (!hr || !employee) {
    const { data: me } = await supabase.from("employees").select("id").eq("profile_id", staff.id).maybeSingle();
    if (!me) redirect(`${back}?erreur=${msg("Votre compte n'est pas encore rattaché à un dossier du personnel : contactez les RH.")}`);
    employee = me!.id;
  }
  const { error } = await supabase.from("leaves").insert({
    clinic_id: staff.clinic_id, employee_id: employee, kind, start_date: from, end_date: to, reason: str(f.get("reason")),
    status: hr && f.get("approve") === "1" ? "approuve" : "demande",
  });
  if (error) redirect(`${back}?erreur=${msg(error.message)}`);
  revalidatePath(back);
  redirect(`${back}?ok=conge`);
}

export async function decideLeave(id: string, decision: "approuve" | "refuse", f: FormData) {
  await requireRole(HR);
  const supabase = await createClient();
  const { error } = await supabase.from("leaves").update({ status: decision, decision_note: str(f.get("note")) }).eq("id", id).eq("status", "demande");
  if (error) redirect(`/rh/conges?erreur=${msg(error.message)}`);
  revalidatePath("/rh/conges");
  redirect(`/rh/conges?ok=${decision}`);
}

export async function cancelLeave(id: string, f: FormData) {
  await getStaff();
  const supabase = await createClient();
  const back = String(f.get("back") ?? "/mon-espace");
  const { error } = await supabase.rpc("cancel_my_leave", { p_leave: id });
  if (error) redirect(`${back}?erreur=${msg(error.message)}`);
  redirect(`${back}?ok=annule`);
}

export async function preparePayRun(f: FormData) {
  await requireRole(HR);
  const supabase = await createClient();
  const m = String(f.get("month") ?? "");
  if (!/^\d{4}-\d{2}$/.test(m)) redirect(`/rh/paie?erreur=${msg("Choisissez le mois.")}`);
  const { data, error } = await supabase.rpc("prepare_pay_run", { p_month: `${m}-01` });
  if (error) redirect(`/rh/paie?erreur=${msg(error.message)}`);
  redirect(`/rh/paie/${data}?ok=preparee`);
}

export async function validatePayRun(id: string) {
  await requireRole(HR);
  const supabase = await createClient();
  const { error } = await supabase.rpc("validate_pay_run", { p_run: id });
  if (error) redirect(`/rh/paie/${id}?erreur=${msg(error.message)}`);
  redirect(`/rh/paie/${id}?ok=validee`);
}

export async function payPayRun(id: string, f: FormData) {
  await requireRole(["admin", "rh", "comptable"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("pay_pay_run", { p_run: id, p_date: date(f.get("paid_on")) ?? todayISO() });
  if (error) redirect(`/rh/paie/${id}?erreur=${msg(error.message)}`);
  redirect(`/rh/paie/${id}?ok=payee`);
}

export async function addPayItem(slip: string, f: FormData) {
  const staff = await requireRole(HR);
  const supabase = await createClient();
  const kind = pick(f.get("kind"), ["gain", "gain_exonere", "retenue"], "gain");
  const amount = toInt(f.get("amount")), label = str(f.get("label"));
  if (!label || amount <= 0) redirect(`/rh/paie/bulletin/${slip}?erreur=${msg("Libellé et montant obligatoires.")}`);
  const { error } = await supabase.from("payslip_items").insert({ clinic_id: staff.clinic_id, payslip_id: slip, kind, label, amount });
  if (error) redirect(`/rh/paie/bulletin/${slip}?erreur=${msg(error.message)}`);
  await supabase.rpc("recompute_payslip", { p_slip: slip });
  redirect(`/rh/paie/bulletin/${slip}?ok=element`);
}

export async function removePayItem(slip: string, item: string) {
  await requireRole(HR);
  const supabase = await createClient();
  const { error } = await supabase.from("payslip_items").delete().eq("id", item);
  if (error) redirect(`/rh/paie/bulletin/${slip}?erreur=${msg(error.message)}`);
  await supabase.rpc("recompute_payslip", { p_slip: slip });
  redirect(`/rh/paie/bulletin/${slip}?ok=element`);
}

export async function recomputeSlip(slip: string) {
  await requireRole(HR);
  const supabase = await createClient();
  const { error } = await supabase.rpc("recompute_payslip", { p_slip: slip });
  if (error) redirect(`/rh/paie/bulletin/${slip}?erreur=${msg(error.message)}`);
  redirect(`/rh/paie/bulletin/${slip}?ok=recalcule`);
}

const NUM = ["ipres_rg_employee", "ipres_rg_employer", "ipres_rg_ceiling", "ipres_rc_employee", "ipres_rc_employer", "ipres_rc_ceiling", "css_pf_rate", "css_at_rate", "css_ceiling",
  "ipm_employee", "ipm_employer", "ipm_ceiling", "cfce_rate", "transport_exempt", "abatement_rate", "abatement_ceiling", "leave_days_per_month"];

export async function saveSettings(f: FormData) {
  const staff = await requireRole(HR);
  const supabase = await createClient();
  const row: Record<string, unknown> = { clinic_id: staff.clinic_id, ipm_enabled: f.get("ipm_enabled") === "1", seniority_enabled: f.get("seniority_enabled") === "1", updated_at: new Date().toISOString() };
  for (const k of NUM) {
    const v = Number(String(f.get(k) ?? "").replace(/\s/g, "").replace(",", "."));
    if (isNaN(v) || v < 0) redirect(`/rh/parametres?erreur=${msg(`Valeur invalide : ${k}`)}`);
    row[k] = v;
  }
  for (const k of ["ir_brackets", "family_reductions", "trimf_brackets"]) {
    try { const j = JSON.parse(String(f.get(k))); if (!Array.isArray(j)) throw 0; row[k] = j; }
    catch { redirect(`/rh/parametres?erreur=${msg(`Tableau invalide : ${k}`)}`); }
  }
  const { error } = await supabase.from("payroll_settings").upsert(row);
  if (error) redirect(`/rh/parametres?erreur=${msg(error.message)}`);
  redirect(`/rh/parametres?ok=1`);
}
