import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/** Notification Orange Money Web Payment (notif_url) : { status, notif_token, txnid }. */
export async function POST(req: Request, { params }: { params: Promise<{ request: string }> }) {
  const { request } = await params;
  const body = await req.json().catch(() => null) as { status?: string; notif_token?: string; txnid?: string } | null;
  if (!body?.notif_token) return NextResponse.json({ error: "notification invalide" }, { status: 400 });
  const db = createServiceClient();
  const { data: r } = await db.from("payment_requests").select("id, amount, notif_token").eq("id", request).eq("provider", "orange_money").maybeSingle();
  const a = Buffer.from(r?.notif_token ?? ""), b = Buffer.from(body.notif_token);
  if (!r || !r.notif_token || a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return NextResponse.json({ error: "jeton invalide" }, { status: 401 });
  }
  if (body.status === "SUCCESS") {
    const { data, error } = await db.rpc("confirm_payment_request", { p_request: r.id, p_amount: r.amount, p_tx: body.txnid ?? null, p_raw: body });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true, result: data });
  }
  if (body.status === "FAILED") await db.rpc("fail_payment_request", { p_request: r.id, p_status: "echouee", p_error: "Paiement refusé par Orange Money", p_raw: body });
  return NextResponse.json({ ok: true });
}
