"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str, todayISO } from "@/lib/format";

const msg = (s: string) => encodeURIComponent(s);
const num = (v: FormDataEntryValue | null) => { const s = String(v ?? "").replace(/\s/g, "").replace(",", "."); return s === "" ? null : Number(s); };
const W = ["admin", "technique", "achats"] as const;
const back = (path: string, ok: string, error: { message: string } | null, hint?: string) => {
  if (error) redirect(`${path}?erreur=${msg(error.message.includes("check") && hint ? hint : error.message)}`);
  revalidatePath(path); redirect(`${path}?ok=${ok}`);
};

export async function addReading(pointId: string, f: FormData) {
  const staff = await requireRole([...W]);
  const supabase = await createClient();
  const { error } = await supabase.from("haccp_readings").insert({ clinic_id: staff.clinic_id, point_id: pointId, value_c: num(f.get("value_c")), corrective_action: str(f.get("corrective_action")) });
  back("/restauration/haccp", "releve", error, "Température invalide.");
}
export async function addPoint(f: FormData) {
  const staff = await requireRole([...W]);
  const supabase = await createClient();
  const { error } = await supabase.from("haccp_points").insert({ clinic_id: staff.clinic_id, name: str(f.get("name")) ?? "", kind: String(f.get("kind") ?? "autre"), min_c: num(f.get("min_c")), max_c: num(f.get("max_c")) });
  back("/restauration/haccp", "point", error, "Nom et au moins une limite (minimum ou maximum) obligatoires.");
}
export async function addReception(f: FormData) {
  const staff = await requireRole([...W]);
  const supabase = await createClient();
  const d = String(f.get("use_by") ?? "");
  const { error } = await supabase.from("food_receptions").insert({ clinic_id: staff.clinic_id, supplier: "", supplier_id: str(f.get("supplier_id")), order_id: str(f.get("order_id")),
    delivery_reference: str(f.get("delivery_reference")), quantity: num(f.get("quantity")), unit: str(f.get("unit")),
    exception_reason: str(f.get("exception_reason")), product: str(f.get("product")) ?? "", lot: str(f.get("lot")), use_by: /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null, temperature_c: num(f.get("temperature_c")), accepted: f.get("accepted") !== "non", refusal_reason: str(f.get("refusal_reason")) });
  back("/restauration/haccp", "reception", error, "Indiquez le motif du refus.");
}
export async function addSample(f: FormData) {
  const staff = await requireRole([...W]);
  const supabase = await createClient();
  const { data: s } = await supabase.from("kitchen_settings").select("sample_retention_days").maybeSingle();
  if (!s?.sample_retention_days) redirect(`/restauration/haccp?erreur=${msg("Saisissez d'abord la durée de conservation des plats témoins (paramètres).")}`);
  const day = todayISO();
  const keep = new Date(Date.parse(day) + s!.sample_retention_days! * 864e5).toISOString().slice(0, 10);
  const { error } = await supabase.from("food_samples").insert({ clinic_id: staff.clinic_id, meal_date: day, meal: String(f.get("meal") ?? "dejeuner"), dish: str(f.get("dish")) ?? "", keep_until: keep });
  back("/restauration/haccp", "temoin", error, "Indiquez le plat.");
}
export async function discardSample(id: string) {
  await requireRole([...W]);
  const supabase = await createClient();
  const { error } = await supabase.from("food_samples").update({ discarded_at: new Date().toISOString() }).eq("id", id);
  back("/restauration/haccp", "elimine", error);
}
export async function saveKitchenSettings(f: FormData) {
  const staff = await requireRole(["admin", "technique"]);
  const supabase = await createClient();
  const { error } = await supabase.from("kitchen_settings").upsert({ clinic_id: staff.clinic_id, sample_retention_days: num(f.get("sample_retention_days")), menu_cycle_weeks: num(f.get("menu_cycle_weeks")) ?? 4, updated_at: new Date().toISOString() });
  back("/restauration/haccp", "parametres", error, "Durées invalides.");
}
export async function saveMenu(week: number, diet: string, f: FormData) {
  const staff = await requireRole([...W]);
  const supabase = await createClient();
  const rows: { clinic_id: string; week: number; weekday: number; meal: string; diet: string; dishes: string }[] = [];
  const empty: { weekday: number; meal: string }[] = [];
  for (let d = 1; d <= 7; d++) for (const meal of ["petit_dejeuner", "dejeuner", "diner"]) {
    const v = str(f.get(`m_${d}_${meal}`));
    if (v) rows.push({ clinic_id: staff.clinic_id, week, weekday: d, meal, diet, dishes: v }); else empty.push({ weekday: d, meal });
  }
  if (rows.length) { const { error } = await supabase.from("menu_items").upsert(rows); if (error) redirect(`/restauration/menus?semaine=${week}&regime=${diet}&erreur=${msg(error.message)}`); }
  for (const e of empty) await supabase.from("menu_items").delete().eq("week", week).eq("diet", diet).eq("weekday", e.weekday).eq("meal", e.meal);
  revalidatePath("/restauration/menus");
  redirect(`/restauration/menus?semaine=${week}&regime=${diet}&ok=1`);
}
