"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";

const ID = "[0-9a-f-]{36}";
const FIELD = new RegExp(`^r__(${ID})__(${ID})__(.+)$`);

/**
 * Saisie en série à la paillasse : les valeurs de plusieurs demandes sont enregistrées en une fois, chacune fusionnée
 * avec les résultats déjà saisis de sa demande (les autres analyses ne sont pas touchées). Mode « tech » = validation
 * technique ; la validation biologique reste demande par demande (contrôle qualité, valeurs critiques).
 */
export async function saveBench(f: FormData) {
  const staff = await requireRole(["admin", "labo"]);
  const supabase = await createClient();
  const poste = String(f.get("poste") ?? "");
  const mode = f.get("mode") === "tech" ? "tech" : "save";
  const byOrder = new Map<string, Record<string, Record<string, string>>>();
  for (const [k, v] of f.entries()) {
    const m = FIELD.exec(k); const val = String(v).trim();
    if (!m || !val) continue;
    const o = byOrder.get(m[1]) ?? {}; (o[m[2]] ??= {})[m[3]] = val; byOrder.set(m[1], o);
  }
  const back = `/labo/paillasse?poste=${encodeURIComponent(poste)}`;
  if (!byOrder.size) redirect(`${back}&erreur=${encodeURIComponent("Aucune valeur saisie.")}`);
  const ids = [...byOrder.keys()];
  const { data: existing } = await supabase.from("lab_results").select("order_id, results, comment, validated_at").in("order_id", ids);
  const prev = new Map((existing ?? []).map((r) => [r.order_id as string, r]));
  let saved = 0; const errors: string[] = [];
  for (const [order, vals] of byOrder) {
    const p = prev.get(order);
    if (p?.validated_at) { errors.push("demande déjà validée par le biologiste"); continue; }
    const merged = { ...((p?.results ?? {}) as Record<string, Record<string, string>>) };
    for (const [item, params] of Object.entries(vals)) merged[item] = { ...(merged[item] ?? {}), ...params };
    const { error } = await supabase.from("lab_results").upsert({ order_id: order, clinic_id: staff.clinic_id, results: merged, comment: p?.comment ?? null });
    if (error) { errors.push(error.message); continue; }
    await supabase.from("lab_orders").update({ status: "resultats" }).eq("id", order).eq("status", "prelevee");
    const { error: e2 } = await supabase.rpc("lab_structure", { p_order: order, p_mode: mode });
    if (e2) { errors.push(e2.message); continue; }
    saved++;
  }
  revalidatePath("/labo");
  redirect(`${back}&ok=${saved}&mode=${mode}${errors.length ? `&erreur=${encodeURIComponent(`${errors.length} demande(s) non enregistrée(s) : ${[...new Set(errors)].join(" ; ")}`)}` : ""}`);
}
