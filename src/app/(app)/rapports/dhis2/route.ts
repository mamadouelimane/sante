import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { INDICATORS, monthlyValues } from "@/lib/dhis2";

// Export mensuel au format dataValueSet de DHIS2 (import direct dans l'entrepôt national), ou CSV.
export async function GET(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: me } = await supabase.from("profiles").select("role, clinic:clinics(name, dhis2_org_unit, facility_code)").eq("id", user?.id ?? "").maybeSingle();
  if (!me || !["admin", "direction"].includes(me.role)) return new NextResponse("Accès refusé", { status: 403 });
  const month = /^\d{4}-\d{2}$/.test(req.nextUrl.searchParams.get("mois") ?? "") ? req.nextUrl.searchParams.get("mois")! : new Date().toISOString().slice(0, 7);
  const clinic = me.clinic as unknown as { name: string; dhis2_org_unit: string | null; facility_code: string | null };
  const values = await monthlyValues(month);
  const { data: maps } = await supabase.from("dhis2_mappings").select("indicator, data_element, category_option_combo");
  const map = new Map((maps ?? []).map((m) => [m.indicator, m]));
  const period = month.replace("-", "");
  if (req.nextUrl.searchParams.get("format") === "csv") {
    const rows = [["indicateur", "libelle", "periode", "valeur", "dataElement", "orgUnit"], ...INDICATORS.map((i) => [i.key, i.label, period, String(values[i.key] ?? 0), map.get(i.key)?.data_element ?? "", clinic.dhis2_org_unit ?? ""])];
    return new NextResponse("﻿" + rows.map((r) => r.map((x) => `"${x.replace(/"/g, '""')}"`).join(";")).join("\n"), {
      headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="dhis2-${period}.csv"` },
    });
  }
  const dataValues = INDICATORS.filter((i) => map.get(i.key)).map((i) => ({
    dataElement: map.get(i.key)!.data_element, period, orgUnit: clinic.dhis2_org_unit ?? "", value: String(values[i.key] ?? 0),
    ...(map.get(i.key)!.category_option_combo ? { categoryOptionCombo: map.get(i.key)!.category_option_combo } : {}),
    comment: i.label,
  }));
  const missing = INDICATORS.filter((i) => !map.get(i.key)).map((i) => i.key);
  return NextResponse.json({ dataSet: "", completeDate: new Date().toISOString().slice(0, 10), period, orgUnit: clinic.dhis2_org_unit ?? "", dataValues,
    _gravity: { establishment: clinic.name, facilityCode: clinic.facility_code, unmappedIndicators: missing, values } },
    { headers: { "content-disposition": `attachment; filename="dhis2-${period}.json"` } });
}
