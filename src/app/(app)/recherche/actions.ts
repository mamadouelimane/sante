"use server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";
import { aiCall, parseJson, pseudonymize } from "@/lib/ai-gateway";
import { SEARCH_ROLES as ROLES, systemPrompt, validatePlan } from "@/lib/nl-search";

const today = () => new Date().toISOString().slice(0, 10);

export async function ask(f: FormData) {
  await requireRole([...ROLES]);
  const q = (str(f.get("q")) ?? "").slice(0, 300);
  if (q.length < 4) redirect(`/recherche?erreur=${encodeURIComponent("Posez une question, par exemple : combien de consultations le mois dernier ?")}`);
  const supabase = await createClient();
  const r = await aiCall(supabase, "recherche", { system: systemPrompt(today()), prompt: pseudonymize(q), json: true });
  if (!r.ok) redirect(`/recherche?q=${encodeURIComponent(q)}&erreur=${encodeURIComponent(r.error)}`);
  const plan = validatePlan(parseJson(r.text), today());
  if ("error" in plan) redirect(`/recherche?q=${encodeURIComponent(q)}&inconnu=1`);
  redirect(`/recherche?q=${encodeURIComponent(q)}&plan=${encodeURIComponent(Buffer.from(JSON.stringify(plan)).toString("base64url"))}&via=${encodeURIComponent(`${r.provider}:${r.model}`)}`);
}

export async function rate(q: string, title: string, engine: string, good: boolean) {
  await requireRole([...ROLES]);
  const supabase = await createClient();
  await supabase.rpc("log_search_feedback", { p_question: pseudonymize(q).slice(0, 300), p_answer: title.slice(0, 300), p_engine: engine.slice(0, 80), p_good: good });
  redirect(`/recherche?ok=${good ? "merci" : "note"}`);
}
