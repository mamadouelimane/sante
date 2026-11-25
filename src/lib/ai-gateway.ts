// Passerelle vers les services d'intelligence artificielle (Gemini, DeepSeek).
// Toujours côté serveur. Chaque appel passe par ai_reserve (activation, plafond) puis ai_log_call (journal sans contenu).
import type { SupabaseClient } from "@supabase/supabase-js";

export type Feature = "dictee" | "radio" | "recherche" | "wolof" | "scribe" | "codage" | "preparation" | "reponse" | "rdv" | "reunion";
export type Media = { mime: string; data: Buffer };
export type AiResult = { ok: true; text: string; provider: string; model: string } | { ok: false; error: string };

export const KEYS = { gemini: "GEMINI_API_KEY", deepseek: "DEEPSEEK_API_KEY" } as const;
const GEMINI_BASE = () => process.env.GEMINI_API_BASE || "https://generativelanguage.googleapis.com";
const DEEPSEEK_BASE = () => process.env.DEEPSEEK_API_BASE || "https://api.deepseek.com";
export const hasKey = (p: "gemini" | "deepseek") => !!process.env[KEYS[p]];

/** Retire du texte envoyé au prestataire ce qui identifie directement une personne. */
export function pseudonymize(text: string, names: string[] = []) {
  let t = text
    .replace(/\b(?:\+?221[\s.-]?)?(?:7[05678]|33)[\s.-]?\d{3}[\s.-]?\d{2}[\s.-]?\d{2}\b/g, "[téléphone]")
    .replace(/\b\d{13,17}\b/g, "[identifiant]")
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "[courriel]");
  for (const n of names.filter((x) => x && x.trim().length >= 2)) t = t.replace(new RegExp(`\\b${n.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "gi"), "[nom]");
  return t;
}

async function gemini(model: string, system: string, prompt: string, media?: Media, json = false): Promise<string> {
  const parts: object[] = [{ text: prompt }];
  if (media) parts.push({ inline_data: { mime_type: media.mime, data: media.data.toString("base64") } });
  const r = await fetch(`${GEMINI_BASE()}/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: "POST", signal: AbortSignal.timeout(55_000),
    headers: { "Content-Type": "application/json", "x-goog-api-key": process.env[KEYS.gemini]! },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: "user", parts }],
      generationConfig: { temperature: 0.1, ...(json ? { responseMimeType: "application/json" } : {}) },
    }),
  });
  const body = await r.json().catch(() => null);
  if (!r.ok) throw new Error(`Gemini ${r.status} : ${body?.error?.message ?? "réponse invalide"}`.slice(0, 280));
  const text = (body?.candidates?.[0]?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? "").join("").trim();
  if (!text) throw new Error(`Gemini : réponse vide (${body?.candidates?.[0]?.finishReason ?? body?.promptFeedback?.blockReason ?? "inconnu"})`);
  return text;
}

async function deepseek(model: string, system: string, prompt: string, json = false): Promise<string> {
  const r = await fetch(`${DEEPSEEK_BASE()}/chat/completions`, {
    method: "POST", signal: AbortSignal.timeout(55_000),
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env[KEYS.deepseek]}` },
    body: JSON.stringify({ model, temperature: 0.1, stream: false, messages: [{ role: "system", content: system }, { role: "user", content: prompt }], ...(json ? { response_format: { type: "json_object" } } : {}) }),
  });
  const body = await r.json().catch(() => null);
  if (!r.ok) throw new Error(`DeepSeek ${r.status} : ${body?.error?.message ?? "réponse invalide"}`.slice(0, 280));
  const text = String(body?.choices?.[0]?.message?.content ?? "").trim();
  if (!text) throw new Error("DeepSeek : réponse vide");
  return text;
}

/** Appel unique, journalisé. `supabase` est le client de l'utilisateur connecté (droits et établissement). */
export async function aiCall(supabase: SupabaseClient, feature: Feature, o: { system: string; prompt: string; media?: Media; json?: boolean; clinicId?: string }): Promise<AiResult> {
  const kind = o.media ? (o.media.mime.startsWith("image/") ? "image" : "audio") : "texte";
  // o.clinicId : appel depuis l'espace patient avec le client « service » (pas de compte soignant connecté)
  const { data, error } = o.clinicId
    ? await supabase.rpc("ai_reserve_for", { p_clinic: o.clinicId, p_feature: feature, p_media: kind })
    : await supabase.rpc("ai_reserve", { p_feature: feature, p_media: kind });
  if (error) return { ok: false, error: error.message };
  const { provider, model } = (data as { provider: "gemini" | "deepseek"; model: string }[])[0];
  const log = (status: string, ms: number | null, err: string | null) => supabase.rpc(o.clinicId ? "ai_log_for" : "ai_log_call", {
    ...(o.clinicId ? { p_clinic: o.clinicId } : {}), p_feature: feature, p_provider: provider, p_model: model, p_status: status, p_latency: ms, p_kind: kind, p_bytes: o.media?.data.length ?? Buffer.byteLength(o.prompt), p_error: err,
  });
  if (!hasKey(provider)) {
    await log("refuse", null, `Clé ${KEYS[provider]} absente`);
    return { ok: false, error: `Le service ${provider === "gemini" ? "Gemini" : "DeepSeek"} n'est pas raccordé : la clé ${KEYS[provider]} manque dans les variables d'environnement.` };
  }
  const t0 = Date.now();
  try {
    const text = provider === "gemini" ? await gemini(model, o.system, o.prompt, o.media, o.json) : await deepseek(model, o.system, o.prompt, o.json);
    await log("ok", Date.now() - t0, null);
    return { ok: true, text, provider, model };
  } catch (e) {
    const msg = e instanceof Error ? (e.name === "TimeoutError" ? "Délai dépassé (55 s)" : e.message) : "erreur inconnue";
    await log("erreur", Date.now() - t0, msg);
    return { ok: false, error: `Le service n'a pas répondu correctement : ${msg}` };
  }
}

/** Extrait le premier objet JSON d'une réponse (certains modèles l'entourent de ```json). */
export function parseJson<T>(text: string): T | null {
  const m = text.match(/\{[\s\S]*\}|\[[\s\S]*\]/);
  if (!m) return null;
  try { return JSON.parse(m[0]) as T; } catch { return null; }
}
