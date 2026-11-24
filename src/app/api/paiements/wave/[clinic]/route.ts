import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import { verifyWaveSignature, resolveAccount } from "@/lib/mobile-money";

export const dynamic = "force-dynamic";

/** Webhook Wave : à déclarer chez Wave avec l'adresse /api/paiements/wave/<identifiant de la clinique>. */
export async function POST(req: Request, { params }: { params: Promise<{ clinic: string }> }) {
  const { clinic } = await params;
  const raw = await req.text();
  const db = createServiceClient();
  const { data: row } = await db.from("payment_accounts").select("webhook_secret, enabled").eq("clinic_id", clinic).eq("provider", "wave").maybeSingle();
  const acc = row ? resolveAccount({ ...row, provider: "wave" as const }) : null;
  if (!acc?.webhook_secret) return NextResponse.json({ error: "compte Wave non configuré" }, { status: 404 });
  if (!verifyWaveSignature(acc.webhook_secret, req.headers.get("wave-signature"), raw)) {
    return NextResponse.json({ error: "signature invalide" }, { status: 401 });
  }
  let ev: { type?: string; data?: { id?: string; client_reference?: string; amount?: string; payment_status?: string; transaction_id?: string; last_payment_error?: { message?: string } } };
  try { ev = JSON.parse(raw); } catch { return NextResponse.json({ error: "corps invalide" }, { status: 400 }); }
  const d = ev.data ?? {};
  const { data: r } = await db.from("payment_requests").select("id, clinic_id, provider_ref")
    .eq("id", d.client_reference ?? "00000000-0000-0000-0000-000000000000").eq("clinic_id", clinic).eq("provider", "wave").maybeSingle();
  if (!r) return NextResponse.json({ ok: true, ignored: "demande inconnue" });
  if (ev.type === "checkout.session.completed" && d.payment_status === "succeeded") {
    const { data, error } = await db.rpc("confirm_payment_request", { p_request: r.id, p_amount: Math.round(Number(d.amount)), p_tx: d.transaction_id ?? d.id ?? null, p_raw: ev });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true, result: data });
  }
  if (ev.type === "checkout.session.payment_failed") {
    await db.rpc("fail_payment_request", { p_request: r.id, p_status: "echouee", p_error: d.last_payment_error?.message ?? "Paiement refusé", p_raw: ev });
  }
  return NextResponse.json({ ok: true });
}
