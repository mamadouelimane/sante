import { createClient, createServiceClient } from "@/lib/supabase/server";

/** Pièce d'archive (scan ou document électronique) : réservée à qui voit l'unité ; dossiers patients tracés. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: f } = await supabase.from("archive_files").select("id, unit_id, file_name, mime").eq("id", id).maybeSingle();
  if (!f) return new Response("Pièce introuvable.", { status: 404 });
  const admin = createServiceClient();
  const [{ data: c }, { data: u }] = await Promise.all([admin.from("archive_files").select("content").eq("id", f.id).single(), supabase.from("archive_units").select("patient_id").eq("id", f.unit_id).maybeSingle()]);
  if (!c?.content) return new Response("Pièce éliminée : seule sa description et son empreinte sont conservées.", { status: 410 });
  if (u?.patient_id) await supabase.rpc("log_access", { p_patient: u.patient_id, p_resource: "archives", p_resource_id: f.unit_id });
  const dl = new URL(req.url).searchParams.get("telecharger");
  return new Response(Buffer.from(String(c.content).replace(/^\\x/, ""), "hex"), { headers: { "Content-Type": f.mime === "text/plain" ? "text/plain; charset=utf-8" : f.mime,
    "Content-Disposition": `${dl ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(f.file_name)}`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}
