// Dictée vocale : l'enregistrement (≤ 4 Mo) est transcrit en français par Gemini. Rien n'est conservé :
// ni le son, ni le texte ; seul l'appel est journalisé (durée, taille, résultat).
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { aiCall } from "@/lib/ai-gateway";

export const runtime = "nodejs";
export const maxDuration = 60;
const ROLES = ["admin", "medecin", "infirmier", "imagerie", "labo"];
const MIME = /^audio\/(webm|ogg|mp4|mpeg|mp3|wav|x-wav|aac|m4a|flac)(;.*)?$/;
const SYSTEM = `Tu es un secrétaire médical d'un hôpital sénégalais. Tu transcris la dictée d'un soignant.
Règles : transcris fidèlement, en français, avec la ponctuation ; écris les termes médicaux, médicaments, doses et unités correctement (mg, ml, mmHg, °C) ;
si un passage est dit en wolof, traduis-le en français et fais-le suivre de « [traduit du wolof] » ; si un mot est inaudible, écris « [inaudible] » ;
n'ajoute aucun diagnostic, aucun conseil, aucun commentaire ; ne réponds que par le texte transcrit.`;

export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Connexion requise" }, { status: 401 });
  const { data: me } = await supabase.from("profiles").select("role, active").eq("id", user.id).maybeSingle();
  if (!me?.active || !ROLES.includes(me.role)) return NextResponse.json({ error: "Dictée réservée aux soignants" }, { status: 403 });
  const form = await req.formData().catch(() => null);
  const file = form?.get("audio");
  if (!(file instanceof Blob) || file.size === 0) return NextResponse.json({ error: "Aucun enregistrement reçu" }, { status: 400 });
  if (file.size > 4 * 1024 * 1024) return NextResponse.json({ error: "Enregistrement trop long : dictez par passages de 3 minutes au plus" }, { status: 413 });
  const mime = (file.type || "audio/webm").split(";")[0];
  if (!MIME.test(mime)) return NextResponse.json({ error: `Format audio non pris en charge (${mime})` }, { status: 415 });
  const field = String(form?.get("champ") ?? "observation").slice(0, 60);
  const r = await aiCall(supabase, "dictee", {
    system: SYSTEM, prompt: `Transcris cette dictée destinée au champ « ${field} » du dossier.`,
    media: { mime, data: Buffer.from(await file.arrayBuffer()) },
  });
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 422 });
  return NextResponse.json({ text: r.text.replace(/^```[a-z]*\n?|```$/g, "").trim(), provider: r.provider, model: r.model });
}
