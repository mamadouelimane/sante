import { createServiceClient } from "@/lib/supabase/server";
import { processOutbox } from "@/lib/openhim";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Tâche planifiée : envoie à OpenHIM les événements en attente de tous les établissements. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`) return Response.json({ erreur: "non autorisé" }, { status: 401 });
  const r = await processOutbox(createServiceClient(), null, 200);
  return Response.json(r, { headers: { "Cache-Control": "no-store" } });
}
