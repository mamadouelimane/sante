"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str, toInt } from "@/lib/format";

const back = (q: string): never => { revalidatePath("/bloc/attente"); redirect(`/bloc/attente?${q}`); };

export async function addWaitlist(f: FormData) {
  await requireRole(["admin", "medecin"]);
  const supabase = await createClient();
  const { data: p } = await supabase.from("patients").select("id").eq("file_number", (str(f.get("file")) ?? "").toUpperCase()).maybeSingle();
  if (!p) back(`erreur=${encodeURIComponent("Numéro de dossier introuvable.")}`);
  const { error } = await supabase.rpc("add_waitlist", { p_patient: p!.id, p_procedure: str(f.get("procedure")) ?? "", p_specialty: str(f.get("specialty")), p_surgeon: str(f.get("surgeon_id")), p_priority: toInt(f.get("priority"), 3), p_note: str(f.get("note")) });
  back(error ? `erreur=${encodeURIComponent(error.message)}` : "ok=inscrit");
}

export async function updateWaitlist(id: string, f: FormData) {
  await requireRole(["admin", "medecin"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("update_waitlist", { p_id: id, p_priority: toInt(f.get("priority"), 0), p_status: str(f.get("status")), p_reason: str(f.get("reason")) });
  back(error ? `erreur=${encodeURIComponent(error.message)}` : "ok=modifie");
}
