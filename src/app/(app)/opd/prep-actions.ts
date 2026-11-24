"use server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";

export async function markPrepSeen(id: string, back: string) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const supabase = await createClient();
  await supabase.rpc("mark_prep_seen", { p_prep: id });
  redirect(back);
}
