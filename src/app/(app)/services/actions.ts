"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str, toInt } from "@/lib/format";

const back = (id: string, q: string) => redirect(`/services/${id}?${q}`);

export async function updateDepartment(id: string, f: FormData) {
  await requireRole(["admin"]);
  const supabase = await createClient();
  const { error } = await supabase.from("departments").update({
    head_id: str(f.get("head_id")), nurse_manager_id: str(f.get("nurse_manager_id")), phone: str(f.get("phone")), location: str(f.get("location")),
    consultation_price: Math.max(0, toInt(f.get("consultation_price"))), annual_budget: Math.max(0, toInt(f.get("annual_budget"))),
    revenue_target: Math.max(0, toInt(f.get("revenue_target"))), cost_center: str(f.get("cost_center")), active: f.get("active") !== "0",
  }).eq("id", id);
  if (error) back(id, `erreur=${encodeURIComponent(error.message)}`);
  revalidatePath(`/services/${id}`);
  back(id, "ok=maj");
}

export async function addAct(id: string, f: FormData) {
  const staff = await requireRole(["admin"]);
  const supabase = await createClient();
  const name = str(f.get("name"));
  if (!name) back(id, `erreur=${encodeURIComponent("Nom de l'acte obligatoire.")}`);
  const { error } = await supabase.from("services").insert({ clinic_id: staff.clinic_id, department_id: id, name, price: Math.max(0, toInt(f.get("price"))) });
  if (error) back(id, `erreur=${encodeURIComponent(error.message)}`);
  revalidatePath(`/services/${id}`);
  back(id, "ok=acte");
}

export async function updateAct(deptId: string, actId: string, f: FormData) {
  await requireRole(["admin"]);
  const supabase = await createClient();
  const { error } = await supabase.from("services").update({ price: Math.max(0, toInt(f.get("price"))), active: f.get("active") !== "0" }).eq("id", actId);
  if (error) back(deptId, `erreur=${encodeURIComponent(error.message)}`);
  revalidatePath(`/services/${deptId}`);
  back(deptId, "ok=acte");
}

const KINDS = ["medecine", "chirurgie", "maternite", "pediatrie", "reanimation", "urgences", "autre"];

/** Unité d'hospitalisation : administrateur, chef de service ou médecin du service (le prix de journée reste à l'administrateur). */
export async function createWard(id: string, f: FormData) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const supabase = await createClient();
  const kind = String(f.get("kind") ?? "medecine");
  const { error } = await supabase.rpc("create_ward", {
    p_department: id, p_name: str(f.get("name")) ?? "", p_kind: KINDS.includes(kind) ? kind : "medecine",
    p_beds: toInt(f.get("beds")), p_daily_rate: toInt(f.get("daily_rate")), p_room: str(f.get("room")) ?? "",
  });
  if (error) back(id, `erreur=${encodeURIComponent(error.message)}#unites`);
  revalidatePath(`/services/${id}`);
  back(id, "ok=unite#unites");
}

export async function addBeds(id: string, wardId: string, f: FormData) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("add_ward_beds", { p_ward: wardId, p_count: toInt(f.get("count")) });
  if (error) back(id, `erreur=${encodeURIComponent(error.message)}#unites`);
  revalidatePath(`/services/${id}`);
  back(id, "ok=lits#unites");
}

export async function setWardRate(id: string, wardId: string, f: FormData) {
  await requireRole(["admin"]);
  const supabase = await createClient();
  const { error } = await supabase.from("wards").update({ daily_rate: Math.max(0, toInt(f.get("daily_rate"))) }).eq("id", wardId);
  if (error) back(id, `erreur=${encodeURIComponent(error.message)}#unites`);
  revalidatePath(`/services/${id}`);
  back(id, "ok=tarif#unites");
}

/** Rattachement d'un agent au service (administrateur, ou chef de service pour un agent sans service). */
export async function assignStaff(id: string, f: FormData) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const supabase = await createClient();
  const profile = str(f.get("profile_id"));
  if (!profile) back(id, `erreur=${encodeURIComponent("Choisissez un agent.")}#equipe`);
  const { error } = await supabase.rpc("assign_staff_department", { p_profile: profile, p_department: id });
  if (error) back(id, `erreur=${encodeURIComponent(error.message)}#equipe`);
  revalidatePath(`/services/${id}`);
  back(id, "ok=equipe#equipe");
}

export async function detachStaff(id: string, profileId: string) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("assign_staff_department", { p_profile: profileId, p_department: null });
  if (error) back(id, `erreur=${encodeURIComponent(error.message)}#equipe`);
  revalidatePath(`/services/${id}`);
  back(id, "ok=retire#equipe");
}
