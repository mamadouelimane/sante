import type { SupabaseClient } from "@supabase/supabase-js";

export type AiSettings = {
  provider: "desactive" | "gemini" | "deepseek"; gemini_model: string; deepseek_model: string;
  allow_dictation: boolean; allow_imaging: boolean; allow_search: boolean; allow_wolof: boolean; daily_limit: number; accepted_at: string | null;
  allow_scribe: boolean; allow_prep: boolean; allow_reply: boolean; allow_bot: boolean; allow_meeting?: boolean;
};
export const AI_DEFAULT: AiSettings = { provider: "desactive", gemini_model: "gemini-3.8-flash", deepseek_model: "deepseek-flash", allow_dictation: false, allow_imaging: false, allow_search: false, allow_wolof: false, daily_limit: 300, accepted_at: null, allow_scribe: false, allow_prep: false, allow_reply: false, allow_bot: false };

export async function getAi(supabase: SupabaseClient): Promise<AiSettings> {
  const { data } = await supabase.from("ai_settings").select("provider, gemini_model, deepseek_model, allow_dictation, allow_imaging, allow_search, allow_wolof, daily_limit, accepted_at, allow_scribe, allow_prep, allow_reply, allow_bot, allow_meeting").maybeSingle();
  return (data as AiSettings | null) ?? AI_DEFAULT;
}
/** Vrai si la fonction est activée (la dictée et la radio passent toujours par Gemini). */
export function aiOn(s: AiSettings, f: "dictee" | "radio" | "recherche" | "wolof" | "scribe" | "preparation" | "reponse" | "rdv" | "reunion") {
  if (s.provider === "desactive") return false;
  const m = { dictee: s.allow_dictation, radio: s.allow_imaging, recherche: s.allow_search, wolof: s.allow_wolof, scribe: s.allow_scribe, preparation: s.allow_prep, reponse: s.allow_reply, rdv: s.allow_bot, reunion: !!s.allow_meeting };
  return !!m[f];
}
