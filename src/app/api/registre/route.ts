import { createServiceClient } from "@/lib/supabase/server";
import { anchorPending } from "@/lib/ledger";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Tâche planifiée quotidienne : scelle un bloc par établissement puis ancre publiquement les blocs en attente. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`) return Response.json({ erreur: "non autorisé" }, { status: 401 });
  const admin = createServiceClient();
  const { data: clinics } = await admin.from("clinics").select("id").is("suspended_at", null);
  let sealed = 0;
  for (const c of clinics ?? []) {
    const { data } = await admin.rpc("seal_ledger_block", { p_clinic: c.id });
    if ((data as { scelle?: boolean } | null)?.scelle) sealed++;
  }
  const anchored = await anchorPending(admin, undefined, 30);
  return Response.json({ blocs_scelles: sealed, ...anchored }, { headers: { "Cache-Control": "no-store" } });
}
