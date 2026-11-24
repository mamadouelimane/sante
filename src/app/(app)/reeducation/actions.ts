"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";
import { BARTHEL } from "@/lib/specialties";

export async function addPlan(f: FormData) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const supabase = await createClient();
  const { data: p } = await supabase.from("patients").select("id").eq("file_number", (str(f.get("file")) ?? "").toUpperCase()).maybeSingle();
  if (!p) redirect(`/reeducation?erreur=${encodeURIComponent("Numéro de dossier introuvable.")}`);
  const { data, error } = await supabase.rpc("add_rehab_plan", { p_patient: p!.id, p_condition: str(f.get("condition")) ?? "", p_impairment: String(f.get("impairment") ?? "autre"), p_goals: str(f.get("goals")) ?? "", p_devices: f.getAll("device").map(String), p_card: f.get("card") === "1" });
  if (error) redirect(`/reeducation?erreur=${encodeURIComponent(error.message)}`);
  redirect(`/reeducation/${data}?ok=cree`);
}

export async function addBarthel(planId: string, f: FormData) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const supabase = await createClient();
  const items = Object.fromEntries(BARTHEL.map(([k]) => [k, Number(f.get(k))]));
  const { data, error } = await supabase.rpc("record_barthel", { p_plan: planId, p_items: items, p_note: str(f.get("note")) });
  revalidatePath(`/reeducation/${planId}`);
  redirect(`/reeducation/${planId}?${error ? `erreur=${encodeURIComponent(error.message)}` : `ok=barthel&score=${data}`}`);
}
