import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

// Réversibilité : export complet des données de l'établissement, en JSON (format ouvert, documenté dans docs/conformite/reversibilite.md).
export const maxDuration = 60;
const BASE_TABLES = ["clinics", "departments", "profiles", "services", "packages", "package_services", "lab_tests", "payers", "wards", "beds",
  "patients", "appointments", "opd_visits", "opd_notes", "lab_orders", "lab_order_items", "lab_results", "admissions", "er_visits",
  "drugs", "stock_lots", "stock_moves", "prescriptions", "prescription_items", "invoices", "invoice_items", "payments",
  "cash_sessions", "claim_batches", "access_log", "audit_log"];

export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: me } = await supabase.from("profiles").select("role, clinic_id").eq("id", user?.id ?? "").maybeSingle();
  if (me?.role !== "admin") return new NextResponse("Accès refusé", { status: 403 });
  await supabase.rpc("log_access", { p_patient: null, p_resource: "export_complet", p_resource_id: null });
  // toutes les tables de l'établissement (liste tenue à jour par la base), plus les tables de référence ci-dessus
  const { data: list } = await supabase.rpc("backup_tables");
  const TABLES = [...new Set([...BASE_TABLES, ...((list ?? []) as { name: string }[]).map((x) => x.name)])].sort();
  const out: Record<string, unknown[]> = {};
  async function dump(t: string) {
    const rows: unknown[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase.from(t).select("*").range(from, from + 999);
      if (error || !data?.length) break;
      rows.push(...data);
      if (data.length < 1000) break;
    }
    out[t] = rows;
  }
  for (let i = 0; i < TABLES.length; i += 8) await Promise.all(TABLES.slice(i, i + 8).map(dump));
  const body = JSON.stringify({ exported_at: new Date().toISOString(), format: "gravity-sante/1", table_count: TABLES.length, row_count: Object.values(out).reduce((n, r) => n + r.length, 0), tables: out }, null, 1);
  return new NextResponse(body, {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="gravity-sante-export-${new Date().toISOString().slice(0, 10)}.json"`,
    },
  });
}
