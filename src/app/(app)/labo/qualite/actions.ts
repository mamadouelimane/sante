"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";

const err = (path: string, m: string): never => redirect(`${path}${path.includes("?") ? "&" : "?"}erreur=${encodeURIComponent(m)}`);
const dec = (v: FormDataEntryValue | null) => { const n = parseFloat(String(v ?? "").replace(",", ".").trim()); return Number.isFinite(n) ? n : null; };

export async function addMaterial(f: FormData) {
  await requireRole(["admin", "labo"]);
  const supabase = await createClient();
  const [test_id, parameter] = String(f.get("target") ?? "").split("::");
  const mean = dec(f.get("target_mean")), sd = dec(f.get("target_sd"));
  if (!test_id || !parameter) err("/labo/qualite", "Choisissez l'examen et le paramètre contrôlés.");
  if (mean === null || sd === null || sd <= 0) err("/labo/qualite", "Moyenne cible et écart type (positif) obligatoires, tels que fournis par le fabricant ou établis sur 20 passages.");
  const { error } = await supabase.from("lab_qc_materials").insert({
    test_id, parameter, level: String(f.get("level") ?? "normal"), name: str(f.get("name")), lot: str(f.get("lot")),
    expires_on: str(f.get("expires_on")), target_mean: mean, target_sd: sd, unit: str(f.get("unit")), analyzer: str(f.get("analyzer")),
  });
  if (error) err("/labo/qualite", error.code === "23505" ? "Ce lot existe déjà pour ce niveau." : error.message);
  revalidatePath("/labo/qualite");
  redirect("/labo/qualite?ok=materiau");
}

/** Saisie de la série du jour : une valeur par matériau renseigné. */
export async function addRuns(f: FormData) {
  await requireRole(["admin", "labo"]);
  const supabase = await createClient();
  const rows: { material_id: string; value: number; analyzer: string | null }[] = [];
  for (const [k, v] of f.entries()) {
    const m = /^v__(.+)$/.exec(k);
    if (!m || !String(v).trim()) continue;
    const n = dec(v);
    if (n === null) err("/labo/qualite", `Valeur illisible : « ${String(v)} ».`);
    rows.push({ material_id: m[1], value: n!, analyzer: str(f.get("analyzer")) });
  }
  if (!rows.length) err("/labo/qualite", "Saisissez au moins une valeur de contrôle.");
  // un passage à la fois, dans l'ordre : les règles inter-niveaux (2-2s, R-4s) voient les précédents
  let rejected = 0, warned = 0;
  for (const r of rows) {
    const { data, error } = await supabase.from("lab_qc_runs").insert(r).select("status").single();
    if (error) err("/labo/qualite", error.message);
    if (data?.status === "rejete") rejected++;
    if (data?.status === "alerte") warned++;
  }
  revalidatePath("/labo/qualite");
  redirect(`/labo/qualite?serie=${rows.length}&rejets=${rejected}&alertes=${warned}`);
}

export async function correctiveAction(materialId: string, runId: string, f: FormData) {
  await requireRole(["admin", "labo"]);
  const supabase = await createClient();
  const path = `/labo/qualite/${materialId}`;
  const { error } = await supabase.from("lab_qc_runs").update({ corrective_action: str(f.get("corrective_action")) }).eq("id", runId);
  if (error) err(path, error.message);
  revalidatePath(path);
  redirect(`${path}?ok=action`);
}

export async function toggleMaterial(materialId: string, active: boolean) {
  await requireRole(["admin", "labo"]);
  const supabase = await createClient();
  const { error } = await supabase.from("lab_qc_materials").update({ active }).eq("id", materialId);
  if (error) err(`/labo/qualite/${materialId}`, error.message);
  redirect(`/labo/qualite/${materialId}?ok=${active ? "active" : "desactive"}`);
}
