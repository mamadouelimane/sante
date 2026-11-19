import { runReminders } from "@/lib/messaging";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Tâche planifiée quotidienne : prépare et envoie les rappels de rendez-vous de tous les établissements. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`) return Response.json({ erreur: "non autorisé" }, { status: 401 });
  const r = await runReminders(null, async (db) => {
    const { data, error } = await db.rpc("queue_appointment_reminders", { p_clinic: null });
    if (error) throw new Error(error.message);
    return (data as number) ?? 0;
  });
  return Response.json(r, { headers: { "Cache-Control": "no-store" } });
}
