"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str, toInt } from "@/lib/format";

const msg = (s: string) => encodeURIComponent(s);
const back = (q: string) => redirect(`/blanchisserie?${q}`);
const num = (v: FormDataEntryValue | null) => { const s = String(v ?? "").replace(/\s/g, "").replace(",", "."); return s === "" ? null : Number(s); };
const done = (ok: string, error: { message: string } | null, hint = "") => { if (error) back(`erreur=${msg(error.message.includes("check") ? hint || "Valeurs invalides." : error.message)}`); revalidatePath("/blanchisserie"); back(`ok=${ok}`); };

export async function collectLinen(f: FormData) {
  const staff = await requireRole(["admin", "technique", "achats", "infirmier"]);
  const supabase = await createClient();
  const { error } = await supabase.from("linen_movements").insert({ clinic_id: staff.clinic_id, kind: "collecte", department_id: str(f.get("department_id")), weight_kg: num(f.get("weight_kg")), bags: toInt(f.get("bags")) || null, category: String(f.get("category") ?? "normal") });
  done("collecte", error, "Service, poids et catégorie du linge sont obligatoires.");
}
export async function moveLinen(f: FormData) {
  const staff = await requireRole(["admin", "technique", "achats"]);
  const supabase = await createClient();
  const kind = String(f.get("kind") ?? "");
  if (!["livraison", "rebut", "achat"].includes(kind)) back(`erreur=${msg("Mouvement inconnu.")}`);
  const { error } = await supabase.from("linen_movements").insert({ clinic_id: staff.clinic_id, kind, department_id: kind === "livraison" ? str(f.get("department_id")) : null, item_id: str(f.get("item_id")), quantity: toInt(f.get("quantity")) || null, reason: str(f.get("reason")) });
  done(kind, error, kind === "rebut" ? "Article, quantité et motif du rebut sont obligatoires." : "Article et quantité obligatoires.");
}
export async function recordCycle(f: FormData) {
  const staff = await requireRole(["admin", "technique", "achats"]);
  const supabase = await createClient();
  const { error } = await supabase.from("wash_cycles").insert({ clinic_id: staff.clinic_id, machine: str(f.get("machine")) ?? "", program: str(f.get("program")), category: String(f.get("category") ?? "normal"), load_kg: num(f.get("load_kg")), temperature_c: num(f.get("temperature_c")), duration_min: toInt(f.get("duration_min")) });
  done("cycle", error, "Machine, charge, température (0 à 100 °C) et durée sont obligatoires.");
}
export async function saveLaundrySettings(f: FormData) {
  const staff = await requireRole(["admin", "technique"]);
  const supabase = await createClient();
  const { error } = await supabase.from("laundry_settings").upsert({ clinic_id: staff.clinic_id, min_temp_c: num(f.get("min_temp_c")), min_duration_min: num(f.get("min_duration_min")), infectious_min_temp_c: num(f.get("infectious_min_temp_c")), infectious_min_duration_min: num(f.get("infectious_min_duration_min")), cost_per_kg: num(f.get("cost_per_kg")), updated_at: new Date().toISOString() });
  done("parametres", error);
}
export async function addLinenItem(f: FormData) {
  const staff = await requireRole(["admin", "technique", "achats"]);
  const supabase = await createClient();
  const { error } = await supabase.from("linen_items").insert({ clinic_id: staff.clinic_id, name: str(f.get("name")) ?? "", category: String(f.get("category") ?? "autre"), unit_weight_g: toInt(f.get("unit_weight_g")) || null, unit_cost: toInt(f.get("unit_cost")) || null });
  done("article", error, "Nom de l'article obligatoire.");
}
