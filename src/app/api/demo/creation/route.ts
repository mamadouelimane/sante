import { NextResponse, type NextRequest } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import { SUPABASE_ANON_KEY, SUPABASE_SERVICE_KEY, SUPABASE_URL } from "@/lib/env";
import { seedDemo } from "@/lib/demo-seed.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Crée l'établissement de démonstration (données fictives) avec les clés du serveur.
 * Exige un jeton à usage unique déposé depuis l'éditeur SQL (table demo_seed_tokens).
 */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const token = typeof body.token === "string" ? body.token : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (token.length < 32) return NextResponse.json({ error: "Jeton invalide" }, { status: 403 });
  const admin = createServiceClient();
  const { data: ok } = await admin.rpc("consume_demo_token", { p_token: token });
  if (!ok) return NextResponse.json({ error: "Jeton invalide ou expiré" }, { status: 403 });
  const lines: string[] = [];
  try {
    const r = await seedDemo({ url: SUPABASE_URL, service: SUPABASE_SERVICE_KEY, anon: SUPABASE_ANON_KEY, password, log: (m: string) => lines.push(m) });
    return NextResponse.json({ ok: true, login: r.login, log: lines });
  } catch (e) {
    return NextResponse.json({ ok: false, error: (e as Error).message, log: lines }, { status: 500 });
  }
}
