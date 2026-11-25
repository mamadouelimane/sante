"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";

export async function saveAi(f: FormData) {
  await requireRole(["admin"]);
  const supabase = await createClient();
  const provider = ["gemini", "deepseek"].includes(str(f.get("provider")) ?? "") ? str(f.get("provider")) : "desactive";
  const { error } = await supabase.rpc("set_ai_settings", {
    p_provider: provider, p_gemini_model: str(f.get("gemini_model")), p_deepseek_model: str(f.get("deepseek_model")),
    p_dictation: f.get("dictee") === "1", p_imaging: f.get("radio") === "1", p_search: f.get("recherche") === "1", p_wolof: f.get("wolof") === "1",
    p_limit: Number(f.get("daily_limit")) || 300, p_accept: f.get("accept") === "1",
  });
  if (error) redirect(`/parametres/ia?erreur=${encodeURIComponent(error.message.includes("check") ? "Nom de modèle invalide (lettres minuscules, chiffres, points et tirets)." : error.message)}`);
  revalidatePath("/parametres/ia");
  redirect("/parametres/ia?ok=enregistre");
}

export async function saveAiExtras(f: FormData) {
  await requireRole(["admin"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_ai_extras", { p_scribe: f.get("scribe") === "1", p_prep: f.get("preparation") === "1", p_reply: f.get("reponse") === "1", p_bot: f.get("rdv") === "1" });
  if (error) redirect(`/parametres/ia?erreur=${encodeURIComponent(error.message)}`);
  const m = await supabase.rpc("set_ai_meeting", { p_on: f.get("reunion") === "1" });
  if (m.error) redirect(`/parametres/ia?erreur=${encodeURIComponent(m.error.message)}`);
  revalidatePath("/parametres/ia");
  redirect("/parametres/ia?ok=enregistre");
}
