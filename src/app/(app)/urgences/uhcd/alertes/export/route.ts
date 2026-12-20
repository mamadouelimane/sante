import { toCsv } from "@/lib/csv";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { CLINICAL } from "@/lib/types";

type ExportAlert = { id: string; kind: string; state: string | null; created_at: string;
  escalated_at: string | null; handled_at: string | null; closed_at: string | null;
  delay_seconds: number | null; overdue: boolean; threshold_minutes: number };

function utcDate(value: string) {
  if (!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) return NaN;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value ? +date : NaN;
}

export async function GET(request: Request) {
  await requireRole(CLINICAL);
  const params = new URL(request.url).searchParams;
  const from = params.get("du") ?? "";
  const to = params.get("au") ?? "";
  const kind = params.get("type") || null;
  const days = (utcDate(to) - utcDate(from)) / 86_400_000;
  if (!(days >= 0 && days <= 365) || (kind && kind !== "retard" && kind !== "critique")) {
    return new Response("Période ou type d’alerte invalide. La période doit couvrir au maximum 366 jours.", { status: 400 });
  }
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("uhcd_exam_alert_dashboard", {
    p_state: null, p_kind: kind, p_overdue: false, p_from: from, p_to: to,
  });
  if (error || !data) return new Response("Export indisponible.", { status: 503 });
  const rows: (string | number | null)[][] = [
    ["Alerte", "Type", "État", "Déclenchement (UTC)", "Escalade (UTC)", "Prise en charge (UTC)",
      "Clôture (UTC)", "Délai de prise en charge (secondes)", "Hors délai", "Seuil de prise en charge (minutes)"],
  ];
  for (const alert of data.alerts as ExportAlert[]) {
    const utc = (stamp: string | null) => stamp ? new Date(stamp).toISOString() : null;
    rows.push([alert.id, alert.kind, alert.state ?? "traitee", utc(alert.created_at), utc(alert.escalated_at),
      utc(alert.handled_at), utc(alert.closed_at), alert.delay_seconds, alert.overdue ? "Oui" : "Non", alert.escalated_at ? alert.threshold_minutes : null]);
  }
  return new Response(toCsv(rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="alertes-uhcd-${from}-${to}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
