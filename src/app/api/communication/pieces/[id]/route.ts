import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return new NextResponse("Non connecté", { status: 401 });
  const { data } = await supabase.from("comm_attachments").select("file_name, mime, content").eq("id", id).maybeSingle();
  if (!data) return new NextResponse("Introuvable", { status: 404 });
  const hex = String(data.content).replace(/^\\x/, "");
  return new NextResponse(Buffer.from(hex, "hex"), { headers: { "Content-Type": data.mime, "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(data.file_name)}`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}
