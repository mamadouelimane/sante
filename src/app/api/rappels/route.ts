import { queueVaccineReminders, runReminders } from "@/lib/messaging";
import { createServiceClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Tâche planifiée quotidienne : prépare et envoie les rappels de rendez-vous et de soins (vaccins, CPN, suivis,
 *  résultats), les rappels d'échéances de paiement et l'escalade des réclamations hors délai, les bordereaux mensuels des entreprises, le contrôle interne, de tous les établissements, dans leur plage horaire d'envoi. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`) return Response.json({ erreur: "non autorisé" }, { status: 401 });
  if (secret) {
    const { error } = await createServiceClient().rpc("remind_er_transfer_report_reading");
    if (error) console.error("Relances de lecture des transferts", error.message);
  }
  const base = process.env.NEXT_PUBLIC_SITE_URL ?? new URL(req.url).origin;
  const r = await runReminders(null, async (db) => {
    const { data, error } = await db.rpc("queue_appointment_reminders", { p_clinic: null });
    if (error) throw new Error(error.message);
    const { data: s, error: e2 } = await db.rpc("queue_satisfaction", { p_clinic: null, p_base: base });
    if (e2) throw new Error(e2.message);
    const { data: c, error: e3 } = await db.rpc("queue_care_reminders", { p_clinic: null });
    if (e3) throw new Error(e3.message);
    const { data: e, error: e4 } = await db.rpc("queue_plan_reminders", { p_clinic: null });
    if (e4) throw new Error(e4.message);
    const { error: e5 } = await db.rpc("escalate_complaints", { p_clinic: null });
    if (e5) throw new Error(e5.message);
    const { error: e6 } = await db.rpc("monthly_batches", { p_clinic: null });
    if (e6) throw new Error(e6.message);
    const { error: e7 } = await db.rpc("run_internal_controls", { p_clinic: null });
    if (e7) throw new Error(e7.message);
    const { error: e8 } = await db.rpc("break_glass_weekly_digest", { p_clinic: null });
    if (e8) throw new Error(e8.message);
    const v = await queueVaccineReminders(db, null);
    return ((data as number) ?? 0) + ((s as number) ?? 0) + ((c as number) ?? 0) + ((e as number) ?? 0) + v;
  });
  return Response.json(r, { headers: { "Cache-Control": "no-store" } });
}
