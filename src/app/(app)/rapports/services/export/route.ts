import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { toCsv } from "@/lib/csv";
import { monthRange } from "@/lib/departments";
import { financeByDepartment } from "@/lib/dept-finance";

export async function GET(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: me } = await supabase.from("profiles").select("role").eq("id", user?.id ?? "").maybeSingle();
  if (!["admin", "direction", "caisse"].includes(me?.role ?? "")) return new NextResponse("Accès refusé", { status: 403 });
  const m = monthRange();
  const du = req.nextUrl.searchParams.get("du") || m.du, au = req.nextUrl.searchParams.get("au") || m.au;
  const { rows, total } = await financeByDepartment(supabase, du, au);
  const body = toCsv([
    ["Code", "Service", "Pôle", "Facturé", "Part organismes", "Part patients", "Encaissé", "Coût maintenance", "Objectif annuel", "Budget annuel"],
    ...rows.map((r) => [r.code, r.name, r.pole, r.billed, r.payer_part, r.patient_part, r.collected, r.maintenance_cost, r.revenue_target, r.annual_budget]),
    ["", "TOTAL", "", total.billed, total.payer_part, total.patient_part, total.collected, total.maintenance_cost, "", ""],
  ]);
  return new NextResponse(body, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="recettes-par-service-${du}-${au}.csv"` } });
}
