import type { SupabaseClient } from "@supabase/supabase-js";
import type { Fin } from "@/lib/departments";

export type Row = Fin & { name: string; code: string | null; pole: string | null; revenue_target: number; annual_budget: number };

/** Recettes et coûts par service sur une période, avec la ligne « non affecté ». */
export async function financeByDepartment(supabase: SupabaseClient, du: string, au: string) {
  const [{ data: deps }, { data: fin }] = await Promise.all([
    supabase.from("departments").select("id, name, code, pole, sort, revenue_target, annual_budget, revenue_center, active").order("sort"),
    supabase.rpc("department_finance", { p_from: du, p_to: au }),
  ]);
  const F = new Map(((fin ?? []) as Fin[]).map((f) => [f.department_id, f]));
  const zero = { billed: 0, payer_part: 0, patient_part: 0, collected: 0, lines: 0, maintenance_cost: 0 };
  const rows: Row[] = (deps ?? []).filter((d) => d.revenue_center || F.has(d.id)).map((d) => {
    const f = F.get(d.id);
    return { department_id: d.id, name: d.name, code: d.code, pole: d.pole, revenue_target: d.revenue_target, annual_budget: d.annual_budget,
      ...zero, ...(f ? Object.fromEntries(Object.entries(f).map(([k, v]) => [k, k === "department_id" ? v : Number(v)])) : {}) } as Row;
  });
  const none = F.get(null);
  if (none && Number(none.billed) > 0) rows.push({ department_id: null, name: "Non affecté", code: null, pole: null, revenue_target: 0, annual_budget: 0, ...zero,
    ...Object.fromEntries(Object.entries(none).map(([k, v]) => [k, k === "department_id" ? v : Number(v)])) } as Row);
  const total = rows.reduce((s, r) => ({ billed: s.billed + r.billed, payer_part: s.payer_part + r.payer_part, patient_part: s.patient_part + r.patient_part,
    collected: s.collected + r.collected, maintenance_cost: s.maintenance_cost + r.maintenance_cost }), { billed: 0, payer_part: 0, patient_part: 0, collected: 0, maintenance_cost: 0 });
  return { rows, total };
}
