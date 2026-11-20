import { createHash } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";

// Application des agents communautaires : le téléphone présente son code d'activation (en-tête X-ASC-Key).
// GET  : feuille de route (visites confiées).  POST : synchronisation des ménages et visites saisis hors ligne.
const json = (b: unknown, status = 200) => NextResponse.json(b, { status, headers: { "cache-control": "no-store" } });

async function agentFor(req: NextRequest) {
  const key = (req.headers.get("x-asc-key") ?? "").trim().toUpperCase();
  if (!/^ASC(-[A-Z2-9]{4}){3}$/.test(key)) return null;
  const db = createServiceClient();
  const { data } = await db.from("community_agents").select("id, active").eq("key_hash", createHash("sha256").update(key).digest("hex")).maybeSingle();
  return data?.active ? { db, id: data.id as string } : null;
}

export async function GET(req: NextRequest) {
  const a = await agentFor(req);
  if (!a) return json({ error: "Code d'activation inconnu ou agent désactivé" }, 401);
  const { data, error } = await a.db.rpc("agent_roadmap", { p_agent: a.id });
  if (error) return json({ error: error.message }, 400);
  return json(data);
}

export async function POST(req: NextRequest) {
  const a = await agentFor(req);
  if (!a) return json({ error: "Code d'activation inconnu ou agent désactivé" }, 401);
  const raw = await req.text();
  if (raw.length > 1_000_000) return json({ error: "Envoi trop volumineux" }, 413);
  let body: { households?: unknown[]; visits?: unknown[] };
  try { body = JSON.parse(raw); } catch { return json({ error: "JSON invalide" }, 400); }
  const households = Array.isArray(body.households) ? body.households.slice(0, 500) : [];
  const visits = Array.isArray(body.visits) ? body.visits.slice(0, 500) : [];
  const { data, error } = await a.db.rpc("agent_sync", { p_agent: a.id, p_households: households, p_visits: visits });
  if (error) return json({ error: error.message }, 400);
  return json(data);
}
