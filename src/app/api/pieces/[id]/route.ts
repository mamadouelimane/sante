import { createClient } from "@/lib/supabase/server";
import { logAccess } from "@/lib/refs";

/** Ouvre une pièce jointe : la base applique les droits du dossier patient ; chaque consultation est tracée. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data } = await supabase.from("patient_attachments").select("patient_id, file_name, mime, content").eq("id", id).is("deleted_at", null).maybeSingle();
  if (!data) return new Response("Pièce introuvable ou accès refusé.", { status: 404 });
  await logAccess(data.patient_id, "piece_jointe", id);
  const hex = String(data.content).replace(/^\\x/, "");
  const body = Buffer.from(hex, "hex");
  return new Response(body, { headers: { "Content-Type": data.mime, "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(data.file_name)}`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}
