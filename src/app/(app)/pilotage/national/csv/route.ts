import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { toCsv } from "@/lib/csv";
import { FACILITY_LEVEL, INDICATORS, type Overview } from "@/lib/national-view";

export async function GET(req: NextRequest) {
  const supabase = await createClient();
  const mois = req.nextUrl.searchParams.get("mois") ?? "";
  const month = /^\d{4}-\d{2}$/.test(mois) ? mois : new Date().toISOString().slice(0, 7);
  const { data, error } = await supabase.rpc("national_overview", { p_month: `${month}-01` });
  if (error) return new NextResponse(error.message, { status: 403 });
  const o = data as Overview;
  const body = toCsv([
    ["Établissement", "Niveau", "Région", "District", ...INDICATORS.map(([, l]) => l), "Lits", "Lits occupés", "Dernière activité"],
    ...o.etablissements.map((f) => [f.nom, FACILITY_LEVEL[f.niveau ?? ""] ?? "", f.region, f.district, ...INDICATORS.map(([k]) => f[k]), f.lits, f.lits_occupes, f.derniere_activite?.slice(0, 10) ?? ""]),
  ]);
  return new NextResponse(body, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="vue-nationale-${month}.csv"` } });
}
