import type { SupabaseClient } from "@supabase/supabase-js";
import { balanceSheet, incomeStatement, type Bal } from "@/lib/financial-statements";

export type Flow = { category: "activite" | "investissement" | "financement"; label: string; inflow: number; outflow: number };

export function yearParam(v: string | undefined) {
  const y = Number(v), now = new Date().getUTCFullYear();
  return Number.isInteger(y) && y >= 2000 && y <= now ? y : now;
}

/** Données des trois états d'un exercice : bilan au 31/12 (ou à ce jour pour l'exercice en cours), compte de résultat, flux. */
export async function loadStatements(supabase: SupabaseClient, year: number) {
  const today = new Date().toISOString().slice(0, 10);
  const from = `${year}-01-01`, end = `${year}-12-31` < today ? `${year}-12-31` : today;
  const prevEnd = `${year - 1}-12-31`;
  const results = await Promise.all([
    supabase.rpc("account_balance", { p_from: "2000-01-01", p_to: end }),
    supabase.rpc("account_balance", { p_from: "2000-01-01", p_to: prevEnd }),
    supabase.rpc("management_balance", { p_from: from, p_to: end }),
    supabase.rpc("treasury_flows", { p_from: from, p_to: end }),
    supabase.from("fiscal_years").select("year, closed_at, result, allocation_entry").eq("year", year).maybeSingle(),
  ]);
  for (const result of results) {
    if (result.error) throw new Error("Impossible de charger les données nécessaires aux états financiers.", { cause: result.error });
  }
  const [{ data: bs }, { data: bsPrev }, { data: pl }, { data: flows }, { data: fy }] = results;
  const cash = (rows: Bal[]) => rows.filter((r) => r.account.startsWith("5")).reduce((s, r) => s + Number(r.solde), 0);
  return {
    from, end, closed: !!fy?.closed_at, fy,
    bilan: balanceSheet((bs ?? []) as Bal[]),
    resultat: incomeStatement((pl ?? []) as Bal[]),
    flows: ((flows ?? []) as Flow[]).map((f) => ({ ...f, inflow: Number(f.inflow), outflow: Number(f.outflow) })),
    cashStart: cash((bsPrev ?? []) as Bal[]), cashEnd: cash((bs ?? []) as Bal[]),
  };
}
