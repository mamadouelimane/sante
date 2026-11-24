// Transcription d'une tranche (≤ 4 Mo) de la consultation enregistrée par le scribe d'ambiance.
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { aiCall } from "@/lib/ai-gateway";
import { SCRIBE_SYSTEM_AUDIO } from "@/lib/scribe";

export const runtime = "nodejs";
export const maxDuration = 60;
const MIME = /^audio\/(webm|ogg|mp4|mpeg|mp3|wav|x-wav|aac|m4a|flac)(;.*)?$/;

export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Connexion requise" }, { status: 401 });
  const { data: me } = await supabase.from("profiles").select("role, active").eq("id", user.id).maybeSingle();
  if (!me?.active || !["admin", "medecin"].includes(me.role)) return NextResponse.json({ error: "Réservé aux médecins" }, { status: 403 });
  const form = await req.formData().catch(() => null);
  if (form?.get("consentement") !== "1") return NextResponse.json({ error: "L'accord du patient pour l'enregistrement est obligatoire" }, { status: 400 });
  const file = form.get("audio");
  if (!(file instanceof Blob) || file.size === 0) return NextResponse.json({ error: "Aucun enregistrement reçu" }, { status: 400 });
  if (file.size > 4 * 1024 * 1024) return NextResponse.json({ error: "Tranche trop longue" }, { status: 413 });
  const mime = (file.type || "audio/webm").split(";")[0];
  if (!MIME.test(mime)) return NextResponse.json({ error: `Format audio non pris en charge (${mime})` }, { status: 415 });
  const r = await aiCall(supabase, "scribe", { system: SCRIBE_SYSTEM_AUDIO, prompt: `Transcris cette partie (n° ${Number(form.get("partie")) || 1}) de la consultation.`, media: { mime, data: Buffer.from(await file.arrayBuffer()) } });
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 422 });
  return NextResponse.json({ text: r.text.replace(/^```[a-z]*\n?|```$/g, "").trim() });
}
