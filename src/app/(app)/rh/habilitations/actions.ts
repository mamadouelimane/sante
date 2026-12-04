"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";

const msg = (s: string) => encodeURIComponent(s);
const ISO = /^\d{4}-\d{2}-\d{2}$/;

export async function addCredential(f: FormData) {
  const staff = await requireRole(["admin", "rh"]);
  const supabase = await createClient();
  const d = (k: string) => (ISO.test(String(f.get(k) ?? "")) ? String(f.get(k)) : null);
  const back = String(f.get("back") ?? "/rh/habilitations");
  const { error } = await supabase.from("employee_credentials").insert({ clinic_id: staff.clinic_id, employee_id: str(f.get("employee_id")), kind: String(f.get("kind") ?? "autre"), label: str(f.get("label")) ?? "",
    issuer: str(f.get("issuer")), reference: str(f.get("reference")), obtained_on: d("obtained_on"), expires_on: d("expires_on"), verified_by: f.get("verified") === "on" ? staff.id : null, verified_at: f.get("verified") === "on" ? new Date().toISOString() : null });
  if (error) redirect(`${back}?erreur=${msg(error.message.includes("check") ? "Intitulé obligatoire ; l'expiration ne peut précéder l'obtention." : error.message)}`);
  revalidatePath(back); redirect(`${back}?ok=1`);
}
export async function removeCredential(id: string) {
  await requireRole(["admin", "rh"]);
  const supabase = await createClient();
  await supabase.from("employee_credentials").delete().eq("id", id);
  revalidatePath("/rh/habilitations"); redirect("/rh/habilitations?ok=supprime");
}
