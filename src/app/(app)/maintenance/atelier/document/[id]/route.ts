import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  await requireRole(["admin", "technique", "direction", "qualite"]);
  const { id } = await params;
  const db = await createClient();
  const { data } = await db.from("maintenance_documents").select("pdf_base64").eq("id", id).maybeSingle();
  if (!data) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(Buffer.from(data.pdf_base64, "base64")), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": "attachment; filename=document-technique.pdf",
      "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
  });
}
