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
