import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/** Téléchargement de la preuve d'un bloc : .bin (empreinte de 32 octets) et .ots (preuve OpenTimestamps). */
export async function GET(req: Request) {
  const u = new URL(req.url);
  const id = Number(u.searchParams.get("id")), format = u.searchParams.get("format");
  const supabase = await createClient();
  const { data: b } = await supabase.from("ledger_blocks").select("height, block_hash, anchor_proof").eq("id", id).maybeSingle();
  if (!b) return new Response("Bloc introuvable", { status: 404 });
  const name = `registre-bloc-${b.height}.bin`;
  if (format === "ots") {
    if (!b.anchor_proof) return new Response("Bloc non encore ancré", { status: 404 });
    return new Response(Buffer.from(b.anchor_proof, "base64"), { headers: { "Content-Type": "application/octet-stream", "Content-Disposition": `attachment; filename="${name}.ots"` } });
  }
  return new Response(Buffer.from(b.block_hash, "hex"), { headers: { "Content-Type": "application/octet-stream", "Content-Disposition": `attachment; filename="${name}"` } });
}
