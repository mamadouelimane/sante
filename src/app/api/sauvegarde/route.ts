import { createServiceClient } from "@/lib/supabase/server";
import { runAutoBackup } from "@/lib/auto-backup";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Tâche de nuit : sauvegarde automatique chiffrée des établissements qui ont déposé leur clé publique (les plus anciennes d'abord). */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`) return Response.json({ erreur: "non autorisé" }, { status: 401 });
  const admin = createServiceClient();
  const deadline = Date.now() + 55_000;
  const { data: clinics } = await admin.from("clinics").select("id").not("backup_public_key", "is", null).is("suspended_at", null);
  const since = new Date(Date.now() - 20 * 3600e3).toISOString();
  const out: Record<string, unknown> = {};
  for (const c of clinics ?? []) {
    if (Date.now() > deadline - 15_000) { out[c.id] = "reporté"; continue; }
    const { count } = await admin.from("backup_archives").select("id", { count: "exact", head: true }).eq("clinic_id", c.id).gte("created_at", since);
    if (count) { out[c.id] = "déjà faite"; continue; }
    out[c.id] = await runAutoBackup(admin, c.id, deadline);
  }
  return Response.json(out, { headers: { "Cache-Control": "no-store" } });
}
