import { createClient, createServiceClient } from "@/lib/supabase/server";
import { MAX_CHUNK, storeChunk } from "@/lib/recordings";

export const dynamic = "force-dynamic";

/** Reçoit un morceau d'enregistrement (envoyé toutes les quelques secondes pendant la réunion, ou depuis un fichier importé). */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const seq = Number(new URL(req.url).searchParams.get("seq"));
  if (!Number.isInteger(seq) || seq < 0 || seq > 100000) return Response.json({ erreur: "Numéro de morceau invalide" }, { status: 400 });
  const supabase = await createClient();
  const { data: r } = await supabase.from("meeting_recordings").select("id, clinic_id, meeting_id, status, mime").eq("id", id).maybeSingle();
  if (!r) return Response.json({ erreur: "Enregistrement introuvable" }, { status: 404 });
  if (r.status !== "en_cours") return Response.json({ erreur: "Enregistrement clos" }, { status: 409 });
  const { data: can } = await supabase.rpc("meeting_can_edit", { p_meeting: r.meeting_id });
  if (!can) return Response.json({ erreur: "Non autorisé" }, { status: 403 });
  const buf = Buffer.from(await req.arrayBuffer());
  if (!buf.length) return Response.json({ erreur: "Morceau vide" }, { status: 400 });
  if (buf.length > MAX_CHUNK) return Response.json({ erreur: "Morceau trop volumineux" }, { status: 413 });
  try { await storeChunk(createServiceClient(), r.clinic_id, r.id, seq, buf, r.mime); }
  catch (e) { return Response.json({ erreur: (e as Error).message }, { status: 500 }); }
  return Response.json({ ok: true, seq, size: buf.length });
}
