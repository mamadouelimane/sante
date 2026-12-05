import { runChecks } from "@/lib/health";
import { createServiceClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/** Sonde publique de disponibilité (à brancher sur un service de surveillance externe, toutes les 5 minutes).
 *  Appelée chaque matin par la tâche planifiée, elle prépare aussi la journée de l'établissement de démonstration. */
export async function GET(req: Request) {
  const source = new URL(req.url).searchParams.get("source") === "cron" ? "cron" : "sonde";
  const r = await runChecks(source);
  const secret = process.env.CRON_SECRET;
  if (source === "cron" && (!secret || req.headers.get("authorization") === `Bearer ${secret}`)) {
    try {
      await createServiceClient().rpc("prepare_demo_day", { p_clinic: null, p_force: false });
    } catch {
      /* la démonstration ne doit jamais faire échouer la sonde */
    }
  }
  return Response.json(r, { status: r.status === "panne" ? 503 : 200, headers: { "Cache-Control": "no-store" } });
}
