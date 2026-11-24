"use server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { toInt } from "@/lib/format";

export async function saveCosts(f: FormData) {
  await requireRole(["admin", "comptable", "direction"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_cost_settings", { p_bed: toInt(f.get("bed"), 25000), p_icu: toInt(f.get("icu"), 90000), p_theatre: toInt(f.get("theatre"), 1500), p_lab: toInt(f.get("lab"), 45), p_act: toInt(f.get("act"), 55) });
  redirect(`/comptabilite/couts?${error ? `erreur=${encodeURIComponent(error.message)}` : "ok=1"}`);
}
