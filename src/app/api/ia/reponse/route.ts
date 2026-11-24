// Brouillon de réponse à un message de patient : proposé au soignant, jamais envoyé sans relecture.
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { aiCall, pseudonymize } from "@/lib/ai-gateway";

export const runtime = "nodejs";
export const maxDuration = 60;
const SYSTEM = `Tu rédiges un BROUILLON de réponse qu'un soignant d'un hôpital sénégalais relira avant de l'envoyer à un patient, via la messagerie sécurisée.
Règles : réponds dans la langue du dernier message du patient (français ou wolof) ; ton courtois, phrases courtes, vouvoiement ;
ne pose aucun diagnostic et ne modifie aucun traitement : si la question l'exige, propose un rendez-vous ou indique que le médecin va examiner la question ;
si le patient décrit un signe de gravité (douleur thoracique, difficulté à respirer, saignement abondant, convulsions, perte de connaissance, forte fièvre chez un nourrisson, femme enceinte qui saigne ou ne sent plus le bébé bouger),
commence par lui dire d'aller immédiatement aux urgences ou d'appeler le 1515 ;
termine par « L'équipe soignante ». N'invente aucune information sur le dossier. Réponds uniquement par le texte du message.`;

export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Connexion requise" }, { status: 401 });
  const b = await req.json().catch(() => null) as { threadId?: string } | null;
  const { data: t } = await supabase.from("message_threads").select("id, subject, patient:patients(first_name, last_name)").eq("id", String(b?.threadId ?? "")).maybeSingle();
  if (!t) return NextResponse.json({ error: "Conversation introuvable" }, { status: 404 });
  const { data: msgs } = await supabase.from("messages").select("author_kind, body, created_at").eq("thread_id", t.id).order("created_at").limit(30);
  if (!msgs?.length || msgs[msgs.length - 1].author_kind === "equipe") return NextResponse.json({ error: "Le dernier message vient déjà de l'équipe" }, { status: 400 });
  const p = t.patient as unknown as { first_name: string; last_name: string } | null;
  const conv = msgs.map((m) => `${m.author_kind === "equipe" ? "Équipe" : "Patient"} : ${m.body}`).join("\n");
  const r = await aiCall(supabase, "reponse", { system: SYSTEM, prompt: pseudonymize(`Objet : ${t.subject}\n${conv}`, p ? [p.first_name, p.last_name] : []) });
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 422 });
  return NextResponse.json({ text: r.text.trim() });
}
