import { runChecks } from "@/lib/health";

export const dynamic = "force-dynamic";

/** Sonde publique de disponibilité (à brancher sur un service de surveillance externe, toutes les 5 minutes). */
export async function GET(req: Request) {
  const source = new URL(req.url).searchParams.get("source") === "cron" ? "cron" : "sonde";
  const r = await runChecks(source);
  return Response.json(r, { status: r.status === "panne" ? 503 : 200, headers: { "Cache-Control": "no-store" } });
}
