"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";

export async function saveSettings(f: FormData) {
  await requireRole(["admin", "pharmacie", "achats"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_forecast_settings", { p_lead: Number(f.get("lead") || 15), p_safety: Number(f.get("safety") || 15), p_cover: Number(f.get("cover") || 90) });
  revalidatePath("/previsions");
  redirect(`/previsions?vue=stocks&${error ? "erreur=" + encodeURIComponent(error.message.includes("check") ? "Valeurs hors limites." : error.message) : "ok=1"}`);
}
