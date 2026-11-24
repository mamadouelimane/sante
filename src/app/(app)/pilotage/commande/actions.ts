"use server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { toInt } from "@/lib/format";

export async function saveCommandSettings(f: FormData) {
  await requireRole(["admin", "direction"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_command_settings", { p_occ: toInt(f.get("occ"), 90), p_er: toInt(f.get("er"), 60), p_bed: toInt(f.get("bed"), 120) });
  redirect(`/pilotage/commande?${error ? `erreur=${encodeURIComponent(error.message)}` : "ok=1"}`);
}
