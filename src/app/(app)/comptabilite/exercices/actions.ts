"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { toInt } from "@/lib/format";

const back = (q: string) => redirect(`/comptabilite/exercices?${q}`);
const msg = (s: string) => encodeURIComponent(s);

/** Clôture de l'exercice : détermination du résultat (131/139) et clôture des douze mois. */
export async function closeYear(year: number) {
  await requireRole(["admin"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("close_fiscal_year", { p_year: year });
  if (error) back(`erreur=${msg(error.message)}`);
  revalidatePath("/comptabilite/exercices");
  back(`ok=cloture&annee=${year}`);
}

/** Affectation du résultat selon la décision de l'organe délibérant (réserves, report à nouveau). */
export async function allocateResult(year: number, f: FormData) {
  await requireRole(["admin"]);
  const d = String(f.get("date") ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) back(`erreur=${msg("Date de la décision invalide")}`);
  const supabase = await createClient();
  const { error } = await supabase.rpc("allocate_result", { p_year: year, p_reserves: toInt(f.get("reserves")) ?? 0, p_date: d });
  if (error) back(`erreur=${msg(error.message)}`);
  revalidatePath("/comptabilite/exercices");
  back(`ok=affectation&annee=${year}`);
}
