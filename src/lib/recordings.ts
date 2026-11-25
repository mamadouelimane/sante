// Enregistrements de réunion : morceaux envoyés pendant l'enregistrement, rangés dans le stockage de fichiers
// (bucket privé « reunions ») ou, à défaut, dans la base. Lecture en flux, avec reprise (Range) pour la navigation.
import { createServiceClient } from "@/lib/supabase/server";

export const BUCKET = "reunions";
export const MAX_CHUNK = 4 * 1024 * 1024;
type Admin = ReturnType<typeof createServiceClient>;

export async function storeChunk(admin: Admin, clinicId: string, recordingId: string, seq: number, buf: Buffer, mime: string) {
  const path = `${clinicId}/${recordingId}/${String(seq).padStart(6, "0")}`;
  let stored: { path: string | null; data: string | null } = { path: null, data: null };
  try {
    await admin.storage.createBucket(BUCKET, { public: false }).catch(() => null);
    const { error } = await admin.storage.from(BUCKET).upload(path, buf, { contentType: mime.split(";")[0], upsert: true });
    if (error) throw error;
    stored = { path, data: null };
  } catch {
    stored = { path: null, data: `\\x${buf.toString("hex")}` };
  }
  const { error } = await admin.rpc("recording_add_chunk", { p_recording: recordingId, p_seq: seq, p_size: buf.length, p_path: stored.path, p_data: stored.data });
  if (error) {
    if (stored.path) await admin.storage.from(BUCKET).remove([stored.path]).catch(() => null);
    throw new Error(error.message);
  }
}

type Chunk = { seq: number; size: number; path: string | null };

export async function chunkList(admin: Admin, recordingId: string): Promise<Chunk[]> {
  const { data } = await admin.from("meeting_recording_chunks").select("seq, size, path").eq("recording_id", recordingId).order("seq");
  return (data ?? []) as Chunk[];
}

async function readChunk(admin: Admin, recordingId: string, c: Chunk): Promise<Buffer> {
  if (c.path) {
    const { data, error } = await admin.storage.from(BUCKET).download(c.path);
    if (error || !data) throw new Error("Morceau illisible");
    return Buffer.from(await data.arrayBuffer());
  }
  const { data } = await admin.from("meeting_recording_chunks").select("data").eq("recording_id", recordingId).eq("seq", c.seq).single();
  return Buffer.from(String(data!.data).replace(/^\\x/, ""), "hex");
}

/** Flux des octets [start, end] de l'enregistrement (bornes incluses). */
export function streamRange(admin: Admin, recordingId: string, chunks: Chunk[], start: number, end: number) {
  return new ReadableStream<Uint8Array>({
    async start(ctrl) {
      try {
        let offset = 0;
        for (const c of chunks) {
          const from = offset, to = offset + c.size - 1;
          offset += c.size;
          if (to < start) continue;
          if (from > end) break;
          const buf = await readChunk(admin, recordingId, c);
          ctrl.enqueue(new Uint8Array(buf.subarray(Math.max(0, start - from), Math.min(c.size, end - from + 1))));
        }
        ctrl.close();
      } catch (e) { ctrl.error(e); }
    },
  });
}

export async function removePaths(admin: Admin, paths: string[]) {
  for (let i = 0; i < paths.length; i += 100) await admin.storage.from(BUCKET).remove(paths.slice(i, i + 100)).catch(() => null);
}

/** Enregistrement complet en mémoire (pour la transcription d'un enregistrement court). */
export async function readAll(admin: Admin, recordingId: string): Promise<Buffer> {
  const parts: Buffer[] = [];
  for (const c of await chunkList(admin, recordingId)) parts.push(await readChunk(admin, recordingId, c));
  return Buffer.concat(parts);
}
