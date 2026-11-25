import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getStaff, can } from "@/lib/session";
import { STORE_VIEW } from "@/lib/store";

export async function GET(req: Request) {
  const staff = await getStaff();
  if (!can(staff, STORE_VIEW)) return new NextResponse("Accès refusé", { status: 403 });
  const u = new URL(req.url);
  const from = u.searchParams.get("du") ?? "", to = u.searchParams.get("au") ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) return new NextResponse("Période invalide", { status: 400 });
  const { data } = await (await createClient()).rpc("consumption_by_department", { p_from: from, p_to: to });
  const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const csv = ["service;centre_de_cout;lignes;valeur_fcfa", ...((data ?? []) as { department: string; cost_center: string | null; lines: number; value: number }[]).map((r) => [esc(r.department), esc(r.cost_center), r.lines, r.value].join(";"))].join("\n");
  return new NextResponse("﻿" + csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="consommation-services-${from}-${to}.csv"` } });
}
