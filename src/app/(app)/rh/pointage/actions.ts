"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getStaff, requireRole } from "@/lib/session";
import { str } from "@/lib/format";

const msg = (s: string) => encodeURIComponent(s);
const num = (v: FormDataEntryValue | null) => { const s = String(v ?? "").replace(/\s/g, "").replace(",", "."); return s === "" ? null : Number(s); };

export async function addTimeEntry(f: FormData) {
  const staff = await requireRole(["admin", "rh"]);
  const supabase = await createClient();
  const day = String(f.get("work_date") ?? ""), a = String(f.get("clock_in") ?? ""), b = String(f.get("clock_out") ?? "");
  const mois = day.slice(0, 7);
  const ts = (t: string, plusDay = false) => { const d = new Date(`${day}T${t}:00+00:00`); if (plusDay) d.setUTCDate(d.getUTCDate() + 1); return d.toISOString(); };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^\d{2}:\d{2}$/.test(a)) redirect(`/rh/pointage?erreur=${msg("Date et heure d'arrivée obligatoires.")}`);
  const { error } = await supabase.from("time_entries").insert({ clinic_id: staff.clinic_id, employee_id: str(f.get("employee_id")), work_date: day, clock_in: ts(a), clock_out: b ? ts(b, b <= a) : null, source: "manuel", note: str(f.get("note")) });
  if (error) redirect(`/rh/pointage?mois=${mois}&erreur=${msg(error.message.includes("check") ? "Durée invalide." : error.message)}`);
  revalidatePath("/rh/pointage"); redirect(`/rh/pointage?mois=${mois}&ok=pointage`);
}
export async function saveTimeSettings(f: FormData) {
  const staff = await requireRole(["admin", "rh"]);
  const supabase = await createClient();
  const { error } = await supabase.from("time_settings").upsert({ clinic_id: staff.clinic_id, overtime_majoration_pct: num(f.get("overtime_majoration_pct")), monthly_hours: num(f.get("monthly_hours")), on_call_flat_amount: num(f.get("on_call_flat_amount")), updated_at: new Date().toISOString() });
  if (error) redirect(`/rh/pointage?erreur=${msg(error.message)}`);
  revalidatePath("/rh/pointage"); redirect("/rh/pointage?ok=parametres");
}
/** Reporte heures supplémentaires et gardes du mois sur le bulletin en brouillon de l'agent (une seule fois). */
export async function exportToPayroll(employeeId: string, month: string, overtime: number, calls: number) {
  const staff = await requireRole(["admin", "rh"]);
  const supabase = await createClient();
  const back = (q: string) => redirect(`/rh/pointage?mois=${month.slice(0, 7)}&${q}`);
  const [{ data: s }, { data: e }, { data: slip }] = await Promise.all([
    supabase.from("time_settings").select("*").maybeSingle(),
    supabase.from("employees").select("base_salary").eq("id", employeeId).single(),
    supabase.from("payslips").select("id, run:pay_runs!inner(month, status)").eq("employee_id", employeeId).eq("run.month", month).eq("run.status", "brouillon").maybeSingle(),
  ]);
  if (!slip) back(`erreur=${msg("Aucune paie en brouillon pour ce mois : préparez d'abord la paie du mois.")}`);
  if ((overtime > 0 && (s?.overtime_majoration_pct === null || s?.overtime_majoration_pct === undefined || !s?.monthly_hours)) || (calls > 0 && (s?.on_call_flat_amount === null || s?.on_call_flat_amount === undefined)))
    back(`erreur=${msg("Saisissez d'abord la majoration des heures supplémentaires, la durée mensuelle et le forfait de garde.")}`);
  const items: { kind: string; label: string; amount: number }[] = [];
  if (overtime > 0) items.push({ kind: "gain", label: `Heures supplémentaires (${overtime.toLocaleString("fr-FR")} h, majoration ${s!.overtime_majoration_pct} %)`, amount: Math.round((Number(e!.base_salary) / Number(s!.monthly_hours)) * overtime * (1 + Number(s!.overtime_majoration_pct) / 100)) });
  if (calls > 0) items.push({ kind: "gain", label: `Gardes (${calls})`, amount: calls * Number(s!.on_call_flat_amount) });
  if (!items.length) back(`erreur=${msg("Rien à reporter.")}`);
  const { error: e1 } = await supabase.from("time_payroll_exports").insert({ employee_id: employeeId, month, clinic_id: staff.clinic_id, payslip_id: slip!.id, overtime_hours: overtime, on_calls: calls });
  if (e1) back(`erreur=${msg(e1.code === "23505" ? "Déjà reporté sur la paie de ce mois." : e1.message)}`);
  const { error } = await supabase.from("payslip_items").insert(items.filter((i) => i.amount > 0).map((i) => ({ ...i, clinic_id: staff.clinic_id, payslip_id: slip!.id })));
  if (error) { await supabase.from("time_payroll_exports").delete().eq("employee_id", employeeId).eq("month", month); back(`erreur=${msg(error.message)}`); }
  await supabase.rpc("recompute_payslip", { p_slip: slip!.id });
  revalidatePath("/rh/pointage"); back("ok=paie");
}
export async function clockMe() {
  await getStaff();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("clock_me");
  redirect(`/mon-espace?${error ? `erreur=${msg(error.message)}` : `pointage=${data}`}`);
}
