import { createClient, createServiceClient } from "@/lib/supabase/server";
import { chunkList, streamRange } from "@/lib/recordings";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Écoute ou téléchargement d'un enregistrement : réservé aux participants de la réunion (droits de la base). */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: r } = await supabase.from("meeting_recordings").select("id, mime, size, file_name, started_at").eq("id", id).maybeSingle();
  if (!r) return new Response("Enregistrement introuvable ou accès refusé.", { status: 404 });
  const admin = createServiceClient();
  const chunks = await chunkList(admin, r.id);
  const total = chunks.reduce((s, c) => s + c.size, 0);
  if (!total) return new Response("Enregistrement vide.", { status: 404 });
  const type = r.mime.split(";")[0];
  const name = r.file_name ?? `reunion-${String(r.started_at).slice(0, 10)}.${type.endsWith("mp4") ? "mp4" : type.endsWith("mpeg") ? "mp3" : "webm"}`;
  const base = { "Content-Type": type, "Accept-Ranges": "bytes", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
    "Content-Disposition": `${new URL(req.url).searchParams.get("telecharger") ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(name)}` };
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") ?? "");
  if (m && (m[1] || m[2])) {
    let start = m[1] ? Number(m[1]) : Math.max(0, total - Number(m[2]));
    let end = m[1] && m[2] ? Math.min(Number(m[2]), total - 1) : total - 1;
    if (start >= total || start > end) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${total}` } });
    start = Math.max(0, start); end = Math.max(start, end);
    return new Response(streamRange(admin, r.id, chunks, start, end), { status: 206, headers: { ...base, "Content-Range": `bytes ${start}-${end}/${total}`, "Content-Length": String(end - start + 1) } });
  }
  return new Response(streamRange(admin, r.id, chunks, 0, total - 1), { headers: { ...base, "Content-Length": String(total) } });
}
