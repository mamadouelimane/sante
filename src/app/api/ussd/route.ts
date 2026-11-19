import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import { handleUssd } from "@/lib/ussd";

// Passerelle USSD : l'agrégateur (opérateur) appelle cette adresse à chaque saisie du patient.
// Authentification par clé secrète propre à l'établissement (en-tête X-USSD-Key ou paramètre « cle »).
const text = (s: string, status = 200) => new NextResponse(s, { status, headers: { "content-type": "text/plain; charset=utf-8" } });

export async function POST(req: NextRequest) {
  const ct = req.headers.get("content-type") ?? "";
  let p: Record<string, string> = {};
  if (ct.includes("application/json")) p = await req.json().catch(() => ({}));
  else { const f = await req.formData().catch(() => null); if (f) f.forEach((v, k) => { p[k] = String(v); }); }
  const serviceCode = String(p.serviceCode ?? ""), phone = String(p.phoneNumber ?? ""), input = String(p.text ?? "");
  const key = req.headers.get("x-ussd-key") ?? req.nextUrl.searchParams.get("cle") ?? "";
  if (!serviceCode || !phone || !key) return text("END Requête incomplète.", 400);
  if (input.length > 200) return text("END Saisie trop longue.", 400);
  const db = createServiceClient();
  const { data: s } = await db.from("ussd_settings").select("clinic_id, secret_hash, active").eq("service_code", serviceCode).maybeSingle();
  const h = createHash("sha256").update(key).digest();
  if (!s?.active || !timingSafeEqual(h, Buffer.from(s.secret_hash, "hex"))) return text("END Service indisponible.", 401);
  return text(await handleUssd(db, s.clinic_id, phone, input));
}
