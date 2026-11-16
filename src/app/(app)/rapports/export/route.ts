import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { buildReports, period } from "@/lib/reports";
import { PAY_METHOD } from "@/lib/labels";

export async function GET(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return new NextResponse("Non connecté", { status: 401 });
  const { data: me } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (me?.role !== "admin" && me?.role !== "direction") return new NextResponse("Accès refusé", { status: 403 });

  const sp = Object.fromEntries(req.nextUrl.searchParams);
  const p = period(sp);
  const r = await buildReports(supabase, p);
  const map: Record<string, { label: string; count: number; amount: number }[]> = {
    encaissements: r.byMethod.map((x) => ({ ...x, label: PAY_METHOD[x.label] ?? x.label })),
    opd: r.opdByDoctor, services: r.services, forfaits: r.packages, consultations: r.consultations, labo: r.lab,
  };
  const rows = map[sp.type] ?? r.services;
  const esc = (s: string | number) => `"${String(s).replace(/"/g, '""')}"`;
  // séparateur « ; » et BOM : s'ouvre directement dans Excel en français
  const csv = "﻿" + ["Libellé;Nombre;Montant (FCFA)", ...rows.map((x) => [esc(x.label), x.count, x.amount].join(";"))].join("\r\n");
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="rapport-${sp.type ?? "services"}-${p.du}-${p.au}.csv"`,
    },
  });
}
