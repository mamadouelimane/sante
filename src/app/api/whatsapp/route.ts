// Webhook WhatsApp Cloud API (Meta) : vérification de l'abonnement (GET) et messages entrants (POST).
import { createHmac, timingSafeEqual } from "node:crypto";
import { createServiceClient } from "@/lib/supabase/server";
import { handleBot, sendWhatsApp } from "@/lib/whatsapp-bot";

import { whatsappFirstVisit } from "@/lib/whatsapp-first-visit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request) {
  const u = new URL(req.url);
  const ok = u.searchParams.get("hub.mode") === "subscribe" && !!process.env.WHATSAPP_VERIFY_TOKEN && u.searchParams.get("hub.verify_token") === process.env.WHATSAPP_VERIFY_TOKEN;
  return ok ? new Response(u.searchParams.get("hub.challenge") ?? "", { status: 200 }) : new Response("Refusé", { status: 403 });
}

export async function POST(req: Request) {
  const raw = await req.text();
  const secret = process.env.WHATSAPP_APP_SECRET;
  if (!secret) return new Response("Webhook non configuré (WHATSAPP_APP_SECRET)", { status: 503 });
  const sig = req.headers.get("x-hub-signature-256") ?? "";
  const exp = `sha256=${createHmac("sha256", secret).update(raw).digest("hex")}`;
  if (Buffer.byteLength(sig) !== exp.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(exp))) return new Response("Signature invalide", { status: 401 });
  let body;
  try { body = JSON.parse(raw || "{}"); } catch { return new Response("JSON incorrect", { status: 400 }); }
  const db = createServiceClient();
  for (const e of body.entry ?? []) for (const ch of e.changes ?? []) {
    const v = ch.value ?? {}; const phoneId = v.metadata?.phone_number_id;
    if (!phoneId || !Array.isArray(v.messages)) continue;
    const { data: clinic } = await db.from("clinics").select("id").eq("whatsapp_phone_id", String(phoneId)).is("suspended_at", null).maybeSingle();
    if (!clinic) continue;
    for (const m of v.messages) {
      const text = m.type === "text" ? m.text?.body : m.type === "interactive" ? (m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title) : null;
      if (!text || !m.from) continue;
      const first = await whatsappFirstVisit(db, clinic.id, String(m.from), String(m.id ?? ""), text);
      if (first !== null) {
        if (first && !await sendWhatsApp(String(phoneId), String(m.from), first)) return new Response("Envoi indisponible", { status: 502 });
        continue;
      }
      const reply = await handleBot(db, clinic.id, String(m.from), String(text), "whatsapp");
      const sent = await sendWhatsApp(String(phoneId), String(m.from), reply);
      if (sent) await db.from("bot_messages").update({ delivered: true }).eq("clinic_id", clinic.id).eq("direction", "out").eq("delivered", false);
    }
  }
  return Response.json({ ok: true });
}
