import type { SupabaseClient } from "@supabase/supabase-js";

export type AiSettings = {
  provider: "desactive" | "gemini" | "deepseek"; gemini_model: string; deepseek_model: string;
  allow_dictation: boolean; allow_imaging: boolean; allow_search: boolean; allow_wolof: boolean; daily_limit: number; accepted_at: string | null;
};
export const AI_DEFAULT: AiSettings = { provider: "desactive", gemini_model: "gemini-3.8-flash", deepseek_model: "deepseek-flash", allow_dictation: false, allow_imaging: false, allow_search: false, allow_wolof: false, daily_limit: 300, accepted_at: null };

export async function getAi(supabase: SupabaseClient): Promise<AiSettings> {
  const { data } = await supabase.from("ai_settings").select("provider, gemini_model, deepseek_model, allow_dictation, allow_imaging, allow_search, allow_wolof, daily_limit, accepted_at").maybeSingle();
  return (data as AiSettings | null) ?? AI_DEFAULT;
}
/** Vrai si la fonction est activée (la dictée et la radio passent toujours par Gemini). */
export function aiOn(s: AiSettings, f: "dictee" | "radio" | "recherche" | "wolof") {
  if (s.provider === "desactive") return false;
  return f === "dictee" ? s.allow_dictation : f === "radio" ? s.allow_imaging : f === "recherche" ? s.allow_search : s.allow_wolof;
}
