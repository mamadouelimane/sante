import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/** Paiement simulé (mode test uniquement) : même confirmation qu'un vrai webhook. */
export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const db = createServiceClient();
  const { data: r } = await db.from("payment_requests").select("id, amount, mode, status").eq("public_token", token).maybeSingle();
  const back = new URL(`/payer/${token}`, req.url);
  if (!r || r.mode !== "test") return NextResponse.json({ error: "paiement simulé impossible" }, { status: 403 });
  const form = await req.formData().catch(() => null);
  if (form?.get("action") === "refuser") {
    await db.rpc("fail_payment_request", { p_request: r.id, p_status: "echouee", p_error: "Paiement refusé (simulation)", p_raw: { simulation: true } });
    back.searchParams.set("retour", "erreur");
  } else {
    await db.rpc("confirm_payment_request", { p_request: r.id, p_amount: r.amount, p_tx: `TEST-${Date.now().toString(36).toUpperCase()}`, p_raw: { simulation: true } });
    back.searchParams.set("retour", "ok");
  }
  return NextResponse.redirect(back, 303);
}
