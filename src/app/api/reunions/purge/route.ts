import { createServiceClient } from "@/lib/supabase/server";
import { removePaths } from "@/lib/recordings";

export const dynamic = "force-dynamic";

/** Tâche quotidienne : efface les enregistrements de réunion arrivés au terme de leur durée de conservation. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`) return Response.json({ erreur: "non autorisé" }, { status: 401 });
  const admin = createServiceClient();
  const { data, error } = await admin.rpc("recordings_purge");
  if (error) return Response.json({ erreur: error.message }, { status: 500 });
  const paths = ((data ?? []) as unknown as string[]).filter(Boolean);
  await removePaths(admin, paths);
  return Response.json({ ok: true, objets_effaces: paths.length }, { headers: { "Cache-Control": "no-store" } });
}
