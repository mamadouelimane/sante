import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { toCsv } from "@/lib/csv";
import { loadStatements, yearParam } from "../data";

/** Liasse CSV (bilan, compte de résultat, flux) pour préparer la déclaration statistique et fiscale (DSF). */
export async function GET(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: me } = await supabase.from("profiles").select("role").eq("id", user?.id ?? "").maybeSingle();
  if (!["admin", "comptable", "direction"].includes(me?.role ?? "")) return new NextResponse("Accès refusé", { status: 403 });
  const year = yearParam(req.nextUrl.searchParams.get("annee") ?? undefined);
  const s = await loadStatements(supabase, year);
  const rows: (string | number | null)[][] = [
    ["État", "Réf.", "Rubrique", "Brut", "Amortissements et dépréciations", "Net"],
    ...s.bilan.actif.map((l) => ["Bilan actif", l.ref, l.label, l.brut ?? 0, l.amort ?? 0, l.net]),
    ["Bilan actif", "BZ", "Total actif", "", "", s.bilan.totalActif],
    ...s.bilan.passif.map((l) => ["Bilan passif", l.ref, l.label, "", "", l.net]),
    ["Bilan passif", "DZ", "Total passif", "", "", s.bilan.totalPassif],
    ...s.resultat.lines.map((l) => ["Compte de résultat", l.ref ?? "", l.label, "", "", l.value]),
    ...s.flows.map((f) => ["Flux de trésorerie", f.category, f.label, f.inflow, f.outflow, f.inflow - f.outflow]),
  ];
  return new NextResponse(toCsv(rows), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="liasse-${year}.csv"` } });
}
