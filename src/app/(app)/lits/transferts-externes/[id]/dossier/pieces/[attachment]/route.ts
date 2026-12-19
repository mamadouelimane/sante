import { createClient } from "@/lib/supabase/server";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string; attachment: string }> }) {
  const { id, attachment } = await params;
  const headers = { "Cache-Control": "private, no-store" };
  const { data } = await (await createClient()).rpc("read_er_transfer_attachment", {
    p_transfer: id, p_attachment: attachment,
  }).maybeSingle<{ filename: string; encoded: string }>();
  if (!data) return new Response(null, { status: 404, headers });
  const filename = encodeURIComponent(data.filename).replace(/['()*]/g, c => `%${c.charCodeAt(0).toString(16)}`);
  return new Response(Uint8Array.from(Buffer.from(data.encoded, "base64")), { headers: {
    ...headers, "Content-Type": "application/pdf", "X-Content-Type-Options": "nosniff",
    "Content-Disposition": `attachment; filename="piece-transfert.pdf"; filename*=UTF-8''${filename}`,
  } });
}
