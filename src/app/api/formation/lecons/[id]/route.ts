import { createClient, createServiceClient } from "@/lib/supabase/server";
import { chunkList, streamRange } from "@/lib/recordings";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Support d'une leçon (document PDF ou enregistrement d'une formation) : réservé au personnel qui voit le cours. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: l } = await supabase.from("course_lessons").select("id, kind, file_name, file_mime, recording_id").eq("id", id).maybeSingle();
  if (!l) return new Response("Leçon introuvable.", { status: 404 });
  const admin = createServiceClient();
  if (l.kind === "document") {
    const { data } = await admin.from("course_lessons").select("file_content").eq("id", l.id).single();
    if (!data?.file_content) return new Response("Document absent.", { status: 404 });
    return new Response(Buffer.from(String(data.file_content).replace(/^\\x/, ""), "hex"), { headers: { "Content-Type": l.file_mime ?? "application/pdf", "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(l.file_name ?? "document.pdf")}`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
  }
  if (l.kind === "enregistrement" && l.recording_id) {
    const { data: r } = await admin.from("meeting_recordings").select("id, mime, status").eq("id", l.recording_id).maybeSingle();
    if (!r || r.status !== "termine") return new Response("Enregistrement indisponible.", { status: 404 });
    const chunks = await chunkList(admin, r.id);
    const total = chunks.reduce((s, c) => s + c.size, 0);
    const base = { "Content-Type": r.mime.split(";")[0], "Accept-Ranges": "bytes", "Cache-Control": "private, no-store" };
    const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") ?? "");
    if (m && (m[1] || m[2])) {
      const start = m[1] ? Number(m[1]) : Math.max(0, total - Number(m[2]));
      const end = m[1] && m[2] ? Math.min(Number(m[2]), total - 1) : total - 1;
      if (start >= total || start > end) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${total}` } });
      return new Response(streamRange(admin, r.id, chunks, start, end), { status: 206, headers: { ...base, "Content-Range": `bytes ${start}-${end}/${total}`, "Content-Length": String(end - start + 1) } });
    }
    return new Response(streamRange(admin, r.id, chunks, 0, total - 1), { headers: { ...base, "Content-Length": String(total) } });
  }
  return new Response("Pas de fichier pour cette leçon.", { status: 404 });
}
