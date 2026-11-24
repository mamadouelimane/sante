// Export du bordereau en Bundle FHIR R4 (ressources Claim), pour un dépôt manuel ou un contrôle.
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { batchClaims } from "@/lib/fhir-claim";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Connexion requise" }, { status: 401 });
  const { data: me } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (!me || !["admin", "caisse", "comptable", "direction"].includes(me.role)) return NextResponse.json({ error: "Droits insuffisants" }, { status: 403 });
  const { data: b } = await supabase.from("claim_batches").select("number").eq("id", id).maybeSingle();
  if (!b) return NextResponse.json({ error: "Bordereau introuvable" }, { status: 404 });
  const { bundle } = await batchClaims(supabase, id);
  return new NextResponse(JSON.stringify(bundle, null, 2), { headers: { "Content-Type": "application/fhir+json; charset=utf-8", "Content-Disposition": `attachment; filename="bordereau-${b.number}-fhir.json"` } });
}
