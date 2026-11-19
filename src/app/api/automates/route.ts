import { createHash } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import { hl7Ack, parseMessage } from "@/lib/analyzers";

// Réception des résultats d'automates : corps = message HL7 v2 ou ASTM brut ; clé de l'automate
// dans l'en-tête X-Instrument-Key. Réponse : ACK HL7, ou texte « OK … » / « ERREUR … » pour ASTM.
export async function POST(req: NextRequest) {
  const key = req.headers.get("x-instrument-key") ?? "";
  const plain = (s: string, status = 200) => new NextResponse(s, { status, headers: { "content-type": "text/plain; charset=utf-8" } });
  if (!key) return plain("ERREUR clé absente", 401);
  const raw = await req.text();
  if (raw.length > 200_000) return plain("ERREUR message trop long", 413);
  const db = createServiceClient();
  const { data: ins } = await db.from("lab_instruments").select("id, clinic_id, protocol, active").eq("key_hash", createHash("sha256").update(key).digest("hex")).maybeSingle();
  if (!ins?.active) return plain("ERREUR automate inconnu ou désactivé", 401);
  const protocol = ins.protocol as "hl7" | "astm";
  const reply = (ok: boolean, text: string, controlId: string | null = null) =>
    protocol === "hl7" ? new NextResponse(hl7Ack(controlId, ok, text), { status: 200, headers: { "content-type": "application/hl7-v2; charset=utf-8" } }) : plain(`${ok ? "OK" : "ERREUR"} ${text}`);
  let parsed;
  try { parsed = parseMessage(raw, protocol); } catch (e) {
    await db.from("lab_instrument_messages").insert({ instrument_id: ins.id, clinic_id: ins.clinic_id, status: "erreur", detail: (e as Error).message, raw: raw.slice(0, 20000) });
    return reply(false, (e as Error).message);
  }
  if (!parsed.samples.length) return reply(false, "Aucun échantillon dans le message", parsed.controlId);
  const out: string[] = [];
  let allOk = true;
  for (const s of parsed.samples) {
    const { data, error } = await db.rpc("integrate_instrument_results", { p_instrument: ins.id, p_sample: s.sample, p_results: s.results, p_raw: raw.slice(0, 20000) });
    const r = (data ?? {}) as { status?: string; detail?: string };
    if (error || r.status === "erreur" || r.status === "inconnu") allOk = false;
    out.push(`${s.sample} : ${error?.message ?? r.detail ?? r.status}`);
  }
  return reply(allOk, out.join(" ; "), parsed.controlId);
}
