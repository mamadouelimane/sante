import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { toCsv } from "@/lib/csv";

/** Livre de paie du mois (CSV) : base des déclarations IPRES, CSS et DGID. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: me } = await supabase.from("profiles").select("role").eq("id", user?.id ?? "").maybeSingle();
  if (!["admin", "rh", "direction", "comptable"].includes(me?.role ?? "")) return new NextResponse("Accès refusé", { status: 403 });
  const { data: run } = await supabase.from("pay_runs").select("month").eq("id", id).maybeSingle();
  if (!run) return new NextResponse("Introuvable", { status: 404 });
  const { data } = await supabase.from("payslips").select("*, employee:employees(matricule, first_name, last_name, ipres_number, css_number), department:departments(code)").eq("run_id", id);
  type R = Record<string, number | string | null> & { employee: { matricule: string; first_name: string; last_name: string; ipres_number: string | null; css_number: string | null }; department: { code: string | null } | null };
  const rows = ((data ?? []) as unknown as R[]).sort((a, b) => a.employee.matricule.localeCompare(b.employee.matricule));
  const cols = ["base_paid", "seniority", "housing", "transport", "responsibility", "variable_taxable", "variable_exempt", "gross", "social_base", "ipres_rg_emp", "ipres_rg_er", "ipres_rc_emp", "ipres_rc_er",
    "ipm_emp", "ipm_er", "css_pf", "css_at", "cfce", "ir", "trimf", "deductions", "net", "employer_cost"] as const;
  const head = ["Matricule", "Nom", "Prénom", "Service", "N° IPRES", "N° CSS", "Jours non payés", "Base payée", "Ancienneté", "Logement", "Transport", "Responsabilité", "Variables soumis", "Variables non soumis",
    "Brut", "Assiette sociale", "IPRES RG salarié", "IPRES RG employeur", "IPRES cadre salarié", "IPRES cadre employeur", "IPM salarié", "IPM employeur", "CSS prest. familiales", "CSS accidents travail",
    "CFCE", "IR", "TRIMF", "Retenues", "Net", "Coût employeur"];
  const body = rows.map((r) => [r.employee.matricule, r.employee.last_name, r.employee.first_name, r.department?.code ?? "", r.employee.ipres_number ?? "", r.employee.css_number ?? "", r.unpaid_days, ...cols.map((c) => r[c])]);
  const tot = ["TOTAL", "", "", "", "", "", "", ...cols.map((c) => rows.reduce((s, r) => s + Number(r[c] ?? 0), 0))];
  return new NextResponse(toCsv([head, ...body, tot] as (string | number | null)[][]), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="livre-de-paie-${run.month.slice(0, 7)}.csv"` },
  });
}
