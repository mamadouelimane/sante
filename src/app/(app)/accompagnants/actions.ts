"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str, toInt } from "@/lib/format";

const msg = (s: string) => encodeURIComponent(s);
const R = ["admin", "accueil", "infirmier", "medecin", "caisse"] as const;
const err = (e: { message: string }) => redirect(`/accompagnants?erreur=${msg(e.message.includes("check") ? "Nom complet obligatoire (3 caractères au moins)." : e.message)}`);

export async function addCompanion(f: FormData) {
  const staff = await requireRole([...R]);
  const supabase = await createClient();
  const { data, error } = await supabase.from("companions").insert({ clinic_id: staff.clinic_id, admission_id: str(f.get("admission_id")), full_name: str(f.get("full_name")) ?? "", phone: str(f.get("phone")), relationship: str(f.get("relationship")), id_document: str(f.get("id_document")), meals: f.get("meals") === "on", lodging: f.get("lodging") === "on" }).select("id").single();
  if (error) err(error);
  revalidatePath("/accompagnants"); redirect(`/accompagnants/badge/${data!.id}`);
}
export async function endCompanion(id: string) {
  await requireRole([...R]);
  const supabase = await createClient();
  await supabase.from("companions").update({ ended_at: new Date().toISOString() }).eq("id", id);
  revalidatePath("/accompagnants"); redirect("/accompagnants?ok=fin");
}
export async function addVisit(f: FormData) {
  const staff = await requireRole([...R]);
  const supabase = await createClient();
  const { data, error } = await supabase.from("visits").insert({ clinic_id: staff.clinic_id, admission_id: str(f.get("admission_id")), visitor_name: str(f.get("visitor_name")) ?? "", phone: str(f.get("phone")) }).select("warnings").single();
  if (error) err(error);
  revalidatePath("/accompagnants");
  const w = (data!.warnings as string[]) ?? [];
  redirect(`/accompagnants?ok=visite${w.length ? `&alerte=${msg(w.join(" ; "))}` : ""}`);
}
export async function endVisit(id: string) {
  await requireRole([...R]);
  const supabase = await createClient();
  await supabase.from("visits").update({ left_at: new Date().toISOString() }).eq("id", id);
  revalidatePath("/accompagnants"); redirect("/accompagnants?ok=depart");
}
export async function saveVisitRule(wardId: string, f: FormData) {
  const staff = await requireRole(["admin"]);
  const supabase = await createClient();
  const from = str(f.get("visit_from")), to = str(f.get("visit_to"));
  const { error } = await supabase.from("ward_visit_rules").upsert({ ward_id: wardId, clinic_id: staff.clinic_id, visit_from: from && to ? from : null, visit_to: from && to ? to : null, max_visitors: str(f.get("max_visitors")) ? toInt(f.get("max_visitors")) : null, companions_allowed: toInt(f.get("companions_allowed"), 1) });
  if (error) err(error);
  revalidatePath("/accompagnants"); redirect("/accompagnants?ok=regles#regles");
}
