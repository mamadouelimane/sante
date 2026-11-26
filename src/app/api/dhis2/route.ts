import { createServiceClient } from "@/lib/supabase/server";
import { previousMonth, previousWeekPeriod } from "@/lib/dhis2";
import { sendAllDhis2 } from "@/lib/dhis2-send";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Tâches planifiées : le 5 de chaque mois, rapport du mois écoulé ; chaque lundi (?semaine=precedente), rapport SIMR
 *  de la semaine épidémiologique écoulée. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`) return Response.json({ erreur: "non autorisé" }, { status: 401 });
  const url = new URL(req.url);
  const week = url.searchParams.get("semaine");
  const month = week ? (/^\d{4}W\d{1,2}$/.test(week) ? week : previousWeekPeriod())
    : /^\d{4}-\d{2}$/.test(url.searchParams.get("mois") ?? "") ? url.searchParams.get("mois")! : previousMonth();
  const r = await sendAllDhis2(createServiceClient(), month);
  return Response.json({ mois: month, etablissements: r }, { headers: { "Cache-Control": "no-store" } });
}
