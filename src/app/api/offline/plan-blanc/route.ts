import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { CRISIS_ENTRY_TYPES, type CrisisEntry } from "@/lib/crisis-offline";

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export async function POST(request: Request) {
  const staff = await requireRole(["admin", "direction", "medecin", "infirmier"]);
  const body = await request.json().catch(() => null) as { entries?: CrisisEntry[] } | null;
  if (!Array.isArray(body?.entries) || body.entries.length > 30) {
    return Response.json({ error: "Lot invalide." }, { status: 400 });
  }
  const db = await createClient();
  const accepted: string[] = [];
  const rejected: { id: string; error: string }[] = [];
  for (const entry of body.entries) {
    if (!entry || typeof entry.id !== "string" || !UUID.test(entry.id)) continue;
    if (entry.authorId !== staff.id || entry.clinicId !== staff.clinic_id) {
      rejected.push({ id: entry.id, error: "Cette saisie appartient à un autre compte ou établissement." });
      continue;
    }
    if (typeof entry.eventId !== "string" || !UUID.test(entry.eventId) || typeof entry.kind !== "string"
      || !Object.hasOwn(CRISIS_ENTRY_TYPES, entry.kind) || typeof entry.entry !== "string"
      || entry.entry.length > 1000 || typeof entry.at !== "string" || !Number.isFinite(Date.parse(entry.at))) {
      rejected.push({ id: entry.id, error: "Saisie invalide." });
      continue;
    }
    const { data, error } = await db.rpc("sync_crisis_offline_entry", {
      p_event: entry.eventId, p_uid: entry.id, p_at: entry.at, p_kind: entry.kind, p_entry: entry.entry,
    });
    if (!error && (data === "importe" || data === "doublon")) accepted.push(entry.id);
    else rejected.push({ id: entry.id, error: error?.message ?? "Saisie non confirmée." });
  }
  return Response.json({ accepted, rejected }, { headers: { "Cache-Control": "no-store" } });
}
