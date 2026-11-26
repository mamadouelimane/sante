"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str, toInt } from "@/lib/format";
import { LEVEL, SURCHARGE, VISIT_TYPE, LAB_CATEGORY } from "@/lib/tariffs";

const P = "/parametres/tarification";
const end = (vue: string, error?: { message: string } | null, ok = "1") => { revalidatePath(P); redirect(`${P}?vue=${vue}&${error ? `erreur=${encodeURIComponent(error.message)}` : `ok=${ok}`}`); };
const num = (v: FormDataEntryValue | null) => { const n = Number(String(v ?? "").replace(",", ".")); return Number.isFinite(n) && n > 0 ? n : null; };

export async function saveLetters(f: FormData) {
  const staff = await requireRole(["admin"]);
  const supabase = await createClient();
  const letters = f.getAll("letter").map(String);
  for (const l of letters) {
    const { error } = await supabase.from("tariff_key_letters").update({ value: Math.max(0, toInt(f.get(`value_${l}`))), label: String(f.get(`label_${l}`) ?? l).trim(), updated_at: new Date().toISOString() }).eq("clinic_id", staff.clinic_id).eq("letter", l);
    if (error) end("lettres", error);
  }
  const nl = (str(f.get("new_letter")) ?? "").toUpperCase();
  if (nl) {
    const { error } = await supabase.from("tariff_key_letters").insert({ clinic_id: staff.clinic_id, letter: nl, label: str(f.get("new_label")) ?? nl, value: Math.max(0, toInt(f.get("new_value"))) });
    if (error) end("lettres", { message: error.code === "23505" ? "Cette lettre existe déjà" : "Lettre invalide (1 à 4 majuscules)" });
  }
  end("lettres");
}

export async function saveConsultationRule(f: FormData) {
  const staff = await requireRole(["admin"]);
  const supabase = await createClient();
  const type = String(f.get("visit_type") ?? ""), level = str(f.get("level")), mode = String(f.get("mode") ?? "prix");
  if (!(type in VISIT_TYPE) || (level && !(level in LEVEL))) end("consultations", { message: "Type ou niveau invalide" });
  const row = {
    clinic_id: staff.clinic_id, visit_type: type, department_id: str(f.get("department_id")), level, doctor_id: str(f.get("doctor_id")),
    price: mode === "prix" ? Math.max(0, toInt(f.get("price"))) : null,
    key_letter: mode === "lettre" ? str(f.get("key_letter")) : null, coefficient: mode === "lettre" ? num(f.get("coefficient")) : null, active: true, updated_at: new Date().toISOString(),
  };
  if (mode === "lettre" && (!row.key_letter || !row.coefficient)) end("consultations", { message: "Choisissez la lettre clé et le coefficient" });
  const { data: existing } = await supabase.from("consultation_tariffs").select("id").eq("visit_type", type)
    .filter("department_id", row.department_id ? "eq" : "is", row.department_id ?? null).filter("level", level ? "eq" : "is", level ?? null).filter("doctor_id", row.doctor_id ? "eq" : "is", row.doctor_id ?? null).maybeSingle();
  const { error } = existing ? await supabase.from("consultation_tariffs").update(row).eq("id", existing.id) : await supabase.from("consultation_tariffs").insert(row);
  end("consultations", error);
}

export async function deleteConsultationRule(id: string) {
  await requireRole(["admin"]);
  const supabase = await createClient();
  const { error } = await supabase.from("consultation_tariffs").delete().eq("id", id);
  end("consultations", error);
}

export async function saveLevels(f: FormData) {
  await requireRole(["admin"]);
  const supabase = await createClient();
  for (const id of f.getAll("id").map(String)) {
    const lv = str(f.get(`level_${id}`));
    const { error } = await supabase.from("profiles").update({ practitioner_level: lv && lv in LEVEL ? lv : null, consultation_fee: Math.max(0, toInt(f.get(`fee_${id}`))) }).eq("id", id);
    if (error) end("praticiens", error);
  }
  end("praticiens");
}

export async function saveSettings(f: FormData) {
  const staff = await requireRole(["admin"]);
  const supabase = await createClient();
  const { data: cur } = await supabase.from("tariff_settings").select("consult_billing_since").maybeSingle();
  const on = f.get("consult_billing") === "on";
  const { error } = await supabase.from("tariff_settings").upsert({
    clinic_id: staff.clinic_id, control_free_days: Math.min(90, Math.max(0, toInt(f.get("control_free_days")))),
    night_from: Math.min(23, Math.max(0, toInt(f.get("night_from"), 20))), night_until: Math.min(23, Math.max(0, toInt(f.get("night_until"), 7))),
    sampling_fee: Math.max(0, toInt(f.get("sampling_fee"))), consult_billing_since: on ? cur?.consult_billing_since ?? new Date().toISOString() : null, updated_at: new Date().toISOString(),
  });
  if (error) end("majorations", error);
  for (const applies of ["consultation", "examen"]) for (const kind of Object.keys(SURCHARGE)) {
    if (applies === "consultation" && kind === "urgence") continue;
    const pct = Math.min(300, Math.max(0, toInt(f.get(`pct_${applies}_${kind}`)))), amt = Math.max(0, toInt(f.get(`amt_${applies}_${kind}`)));
    const { error: e2 } = await supabase.from("tariff_surcharges").upsert({ clinic_id: staff.clinic_id, applies_to: applies, kind, percent: pct, amount: amt });
    if (e2) end("majorations", e2);
  }
  end("majorations");
}

export async function addHoliday(f: FormData) {
  const staff = await requireRole(["admin"]);
  const supabase = await createClient();
  const { error } = await supabase.from("public_holidays").upsert({ clinic_id: staff.clinic_id, day: String(f.get("day") ?? ""), label: String(f.get("label") ?? "").trim() });
  end("majorations", error);
}

export async function removeHoliday(day: string) {
  await requireRole(["admin"]);
  const supabase = await createClient();
  const { error } = await supabase.from("public_holidays").delete().eq("day", day);
  end("majorations", error);
}

/** Catalogue (analyses, imagerie, actes, prestations) : prix fixe ou lettre clé × coefficient, et famille d'analyses. */
export async function saveCatalog(table: "lab_tests" | "imaging_exams" | "billable_acts" | "services", vue: string, f: FormData) {
  await requireRole(["admin"]);
  const supabase = await createClient();
  for (const id of f.getAll("id").map(String)) {
    const letter = str(f.get(`letter_${id}`)), coef = num(f.get(`coef_${id}`));
    const patch: Record<string, unknown> = letter && coef ? { key_letter: letter, coefficient: coef } : { key_letter: null, coefficient: null, price: Math.max(0, toInt(f.get(`price_${id}`))) };
    if (table === "lab_tests") { const c = String(f.get(`cat_${id}`) ?? "autre"); patch.category = c in LAB_CATEGORY ? c : "autre"; }
    const { error } = await supabase.from(table).update(patch).eq("id", id);
    if (error) end(vue, error);
  }
  const pct = toInt(f.get("bulk_pct"));
  if (pct) {
    let q = supabase.from(table).select("id, price, key_letter").is("key_letter", null);
    const cat = str(f.get("bulk_cat"));
    if (table === "lab_tests" && cat) q = q.eq("category", cat);
    const { data } = await q;
    for (const r of data ?? []) await supabase.from(table).update({ price: Math.round((r.price * (100 + pct)) / 100 / 50) * 50 }).eq("id", r.id);
  }
  end(vue);
}

// ---- hospitalisation : catégories de chambre, prix par unité, lits
export async function saveRoomCategory(f: FormData) {
  const staff = await requireRole(["admin"]);
  const supabase = await createClient();
  const id = str(f.get("id"));
  const letter = str(f.get("key_letter")), coef = num(f.get("coefficient"));
  const row = {
    clinic_id: staff.clinic_id, name: String(f.get("name") ?? "").trim(), rank: Math.min(5, Math.max(1, toInt(f.get("rank"), 1))),
    daily_price: letter && coef ? null : Math.max(0, toInt(f.get("daily_price"))), key_letter: letter && coef ? letter : null, coefficient: letter && coef ? coef : null,
    companion_price: Math.max(0, toInt(f.get("companion_price"))), description: str(f.get("description")), active: f.get("active") !== "0",
    is_reference: f.get("is_reference") === "on",
  };
  if (row.is_reference) await supabase.from("room_categories").update({ is_reference: false }).neq("id", id ?? "00000000-0000-0000-0000-000000000000");
  if (!id) {
    const { count } = await supabase.from("room_categories").select("id", { count: "exact", head: true });
    if ((count ?? 0) >= 5) end("hospitalisation", { message: "Cinq catégories au plus" });
  }
  const { error } = id ? await supabase.from("room_categories").update(row).eq("id", id) : await supabase.from("room_categories").insert(row);
  end("hospitalisation", error ? { message: error.code === "23505" ? "Cette catégorie existe déjà" : error.message } : null);
}

export async function saveWardPrices(f: FormData) {
  const staff = await requireRole(["admin"]);
  const supabase = await createClient();
  for (const key of f.getAll("cell").map(String)) {
    const [ward, cat] = key.split(":");
    const v = String(f.get(`p_${key}`) ?? "").trim();
    const { error } = v === ""
      ? await supabase.from("ward_category_prices").delete().eq("ward_id", ward).eq("category_id", cat)
      : await supabase.from("ward_category_prices").upsert({ clinic_id: staff.clinic_id, ward_id: ward, category_id: cat, daily_price: Math.max(0, toInt(v)) });
    if (error) end("hospitalisation", error);
  }
  const { error } = await supabase.from("tariff_settings").upsert({ clinic_id: staff.clinic_id, stay_count: ["h24", "nuitees", "jours"].includes(String(f.get("stay_count"))) ? String(f.get("stay_count")) : "h24", admission_fee: Math.max(0, toInt(f.get("admission_fee"))), updated_at: new Date().toISOString() });
  end("hospitalisation", error);
}

export async function saveBedCategories(f: FormData) {
  await requireRole(["admin"]);
  const supabase = await createClient();
  for (const id of f.getAll("bed").map(String)) {
    const { error } = await supabase.from("beds").update({ category_id: str(f.get(`cat_${id}`)) }).eq("id", id);
    if (error) end("lits", error);
  }
  end("lits");
}
