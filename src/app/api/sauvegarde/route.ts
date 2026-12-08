import { createServiceClient } from "@/lib/supabase/server";
import { runAutoBackup } from "@/lib/auto-backup";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Tâche de nuit : sauvegarde automatique chiffrée des établissements qui ont déposé leur clé publique (les plus anciennes d'abord). */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return Response.json({ erreur: "tâche de sauvegarde non configurée" }, { status: 503 });
  if (req.headers.get("authorization") !== `Bearer ${secret}`) return Response.json({ erreur: "non autorisé" }, { status: 401 });
  const admin = createServiceClient();
  const deadline = Date.now() + 55_000;
  const { data: clinics, error: clinicsError } = await admin.from("clinics").select("id").not("backup_public_key", "is", null).is("suspended_at", null);
  if (clinicsError) return Response.json({ erreur: "inventaire des sauvegardes indisponible" }, { status: 503 });
  const since = new Date(Date.now() - 20 * 3600e3).toISOString();
  const out: Record<string, unknown> = {};
  let degraded = false;
  for (const c of clinics ?? []) {
    if (Date.now() > deadline - 15_000) { out[c.id] = "reporté"; continue; }
    const { count, error } = await admin.from("backup_archives").select("id", { count: "exact", head: true }).eq("clinic_id", c.id).eq("storage", "stockage").gte("created_at", since);
    if (error) { out[c.id] = "vérification indisponible"; degraded = true; continue; }
    if (count) { out[c.id] = "déjà faite"; continue; }
    const result = await runAutoBackup(admin, c.id, deadline);
    out[c.id] = result;
    if (!result.ok || result.storage === "base") degraded = true;
  }
  return Response.json(out, { status: degraded ? 503 : 200, headers: { "Cache-Control": "no-store" } });
}
