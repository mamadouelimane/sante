"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";

const R = ["admin", "rh", "direction"] as const;
const B = "/rh/remplacements";
const back = (error: { message: string } | null, ok: string) => { revalidatePath(B); revalidatePath("/rh/planning"); redirect(`${B}?${error ? `erreur=${encodeURIComponent(error.message)}` : `ok=${ok}`}`); };

export async function requestSwap(kind: "remplacement" | "echange", f: FormData) {
  const staff = await requireRole([...R]);
  const supabase = await createClient();
  const assignment = str(f.get("assignment_id")), to = str(f.get("to_employee_id"));
  if (!assignment || !to) back({ message: "Choisissez le poste et le remplaçant" }, "");
  const { data: a } = await supabase.from("roster_assignments").select("employee_id").eq("id", assignment!).single();
  const { error } = await supabase.from("roster_swaps").insert({ clinic_id: staff.clinic_id, assignment_id: assignment, from_employee_id: a?.employee_id, to_employee_id: to, kind, reason: str(f.get("reason")) });
  back(error && { message: error.message.includes("one_open") ? "Une demande est déjà en attente pour ce poste" : error.message.includes("check") ? "Le remplaçant doit être une autre personne" : error.message }, "demande");
}
export async function decide(id: string, accept: boolean) {
  await requireRole([...R]);
  const { error } = await (await createClient()).rpc("roster_swap_decide", { p_swap: id, p_accept: accept });
  back(error, accept ? "valide" : "refuse");
}
export async function saveWeekly(f: FormData) {
  const staff = await requireRole(["admin", "rh"]);
  const v = str(f.get("weekly_hours"));
  const { error } = await (await createClient()).from("roster_settings").upsert({ clinic_id: staff.clinic_id, weekly_hours: v ? Number(v.replace(",", ".")) : null, updated_at: new Date().toISOString() });
  back(error && { message: "Durée invalide" }, "reglage");
}
