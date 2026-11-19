"use server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export async function answer(token: string, f: FormData) {
  const supabase = await createClient();
  const n = (k: string) => { const v = Number(f.get(k)); return Number.isInteger(v) && v >= 1 && v <= 5 ? v : null; };
  const rec = f.get("recommend");
  const { error } = await supabase.rpc("answer_survey", {
    p_token: token, p_score: n("score"), p_waiting: n("waiting"), p_welcome: n("welcome"),
    p_recommend: rec === "oui" ? true : rec === "non" ? false : null, p_comment: String(f.get("comment") ?? "").slice(0, 1000),
  });
  if (error) redirect(`/avis/${encodeURIComponent(token)}?erreur=${encodeURIComponent(error.message)}`);
  redirect(`/avis/${encodeURIComponent(token)}?merci=1`);
}
