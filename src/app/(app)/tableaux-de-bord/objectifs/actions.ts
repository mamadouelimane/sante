"use server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { INDICATORS } from "@/lib/dashboards";

function num(v: FormDataEntryValue | null) {
  const s = String(v ?? "").replace(/\s/g, "").replace(",", ".");
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? n : NaN;
}

export async function saveTargets(f: FormData) {
  await requireRole(["admin", "direction"]);
  const year = Number(f.get("year")) || new Date().getUTCFullYear();
  const supabase = await createClient();
  const bad = INDICATORS.find((ind) => Number.isNaN(num(f.get(ind.key))));
  if (bad) redirect(`/tableaux-de-bord/objectifs?annee=${year}&erreur=${encodeURIComponent(`Valeur invalide pour « ${bad.label} ». Rien n'a été modifié.`)}`);
  for (const ind of INDICATORS) {
    const v = num(f.get(ind.key));
    const { error } = await supabase.rpc("set_dashboard_target", { p_year: year, p_indicator: ind.key, p_value: v });
    if (error) redirect(`/tableaux-de-bord/objectifs?annee=${year}&erreur=${encodeURIComponent(error.message)}`);
  }
  redirect(`/tableaux-de-bord/objectifs?annee=${year}&ok=etablissement`);
}

export async function saveDepartmentTargets(f: FormData) {
  await requireRole(["admin", "direction"]);
  const supabase = await createClient();
  const entries = [...f.entries()].filter(([k]) => k.startsWith("dep_"));
  if (entries.some(([, v]) => Number.isNaN(num(v)))) redirect(`/tableaux-de-bord/objectifs?erreur=${encodeURIComponent("Objectif de service invalide. Rien n'a été modifié.")}`);
  for (const [k, v] of entries) {
    const n = num(v);
    const { error } = await supabase.rpc("set_department_target", { p_dept: k.slice(4), p_target: Math.round(n ?? 0) });
    if (error) redirect(`/tableaux-de-bord/objectifs?erreur=${encodeURIComponent(error.message)}`);
  }
  redirect("/tableaux-de-bord/objectifs?ok=services");
}
