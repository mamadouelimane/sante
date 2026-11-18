import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { previousWeek, type WeekRow } from "@/lib/idsr";

/** Rapport hebdomadaire SIMR au format CSV (séparateur « ; », compatible Excel), pour le district sanitaire. */
export async function GET(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return new NextResponse("Non connecté", { status: 401 });
  const { data: me } = await supabase.from("profiles").select("role, clinic:clinics(name, dhis2_org_unit)").eq("id", user.id).single();
  if (!["admin", "direction", "medecin", "infirmier", "qualite"].includes(me?.role ?? "")) return new NextResponse("Accès refusé", { status: 403 });
  const pw = previousWeek();
  const year = Number(req.nextUrl.searchParams.get("annee")) || pw.year;
  const week = Number(req.nextUrl.searchParams.get("semaine")) || pw.week;
  const { data: saved } = await supabase.from("idsr_weekly_reports").select("data").eq("year", year).eq("week", week).maybeSingle();
  const rows = (saved?.data as WeekRow[] | undefined) ?? ((await supabase.rpc("idsr_week", { p_year: year, p_week: week })).data as WeekRow[] | null) ?? [];
  const clinic = me?.clinic as unknown as { name: string; dhis2_org_unit: string | null } | null;
  const esc = (s: string) => `"${s.replace(/"/g, '""')}"`;
  const head = ["Établissement", "Code DHIS2", "Année", "Semaine", "Maladie", "0-11 mois", "1-4 ans", "5-14 ans", "15 ans et plus", "Total cas", "Décès", "Confirmés"];
  const lines = rows.map((r) => [esc(clinic?.name ?? ""), clinic?.dhis2_org_unit ?? "", year, week, esc(r.name), r.cas_0_11m, r.cas_1_4, r.cas_5_14, r.cas_15_plus, r.cas, r.deces, r.confirmes].join(";"));
  return new NextResponse("﻿" + [head.join(";"), ...lines].join("\r\n"), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="simr-${year}-S${String(week).padStart(2, "0")}.csv"` },
  });
}
