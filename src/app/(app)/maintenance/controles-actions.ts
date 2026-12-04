"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str, toInt, todayISO } from "@/lib/format";
import { REG_DOMAIN, REG_RESULT } from "@/lib/regulatory";

const msg = (s: string) => encodeURIComponent(s);
const ISO = /^\d{4}-\d{2}-\d{2}$/;

export async function createCheck(f: FormData) {
  const staff = await requireRole(["admin", "technique"]);
  const supabase = await createClient();
  const domain = String(f.get("domain") ?? ""), months = toInt(f.get("frequency_months"));
  const first = String(f.get("next_due_on") ?? "");
  if (!REG_DOMAIN[domain]) redirect(`/maintenance/controles?erreur=${msg("Choisissez le domaine du contrôle.")}`);
  if (months < 1 || months > 120) redirect(`/maintenance/controles?erreur=${msg("Périodicité : de 1 à 120 mois.")}`);
  const { error } = await supabase.from("regulatory_checks").insert({
    clinic_id: staff.clinic_id, equipment_id: str(f.get("equipment_id")), installation: str(f.get("installation")), domain, label: str(f.get("label")) ?? "",
    provider: str(f.get("provider")), frequency_months: months, next_due_on: ISO.test(first) ? first : todayISO(),
  });
  if (error) redirect(`/maintenance/controles?erreur=${msg(error.message.includes("check") ? "Indiquez l'équipement ou l'installation contrôlée, et un libellé." : error.message)}`);
  revalidatePath("/maintenance/controles");
  redirect("/maintenance/controles?ok=cree");
}

export async function recordCheckResult(id: string, f: FormData) {
  const staff = await requireRole(["admin", "technique"]);
  const supabase = await createClient();
  const result = String(f.get("result") ?? ""), d = String(f.get("done_on") ?? "");
  if (!REG_RESULT[result]) redirect(`/maintenance/controles/${id}?erreur=${msg("Choisissez le résultat.")}`);
  if (!ISO.test(d) || d > todayISO()) redirect(`/maintenance/controles/${id}?erreur=${msg("Date du contrôle invalide (pas dans le futur).")}`);
  const { error } = await supabase.from("regulatory_check_results").insert({
    clinic_id: staff.clinic_id, check_id: id, done_on: d, result, provider: str(f.get("provider")), observations: str(f.get("observations")),
    certificate_ref: str(f.get("certificate_ref")), cost: Math.max(0, toInt(f.get("cost"))),
  });
  if (error) redirect(`/maintenance/controles/${id}?erreur=${msg(error.message.includes("check") ? "Décrivez les réserves ou la non-conformité." : error.message)}`);
  revalidatePath("/maintenance/controles");
  redirect(`/maintenance/controles/${id}?ok=${result}`);
}

export async function toggleCheck(id: string, active: boolean) {
  await requireRole(["admin", "technique"]);
  const supabase = await createClient();
  await supabase.from("regulatory_checks").update({ active }).eq("id", id);
  redirect(`/maintenance/controles/${id}`);
}
