"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";
import { addDays } from "@/lib/roster";

const ROLES = ["admin", "rh", "direction"] as const;
const enc = encodeURIComponent;
const url = (week: string, dept: string, q = "") => `/rh/planning?semaine=${week}&service=${dept}${q ? `&${q}` : ""}`;

export async function seedShifts(week: string, dept: string) {
  await requireRole([...ROLES]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("seed_shift_types");
  redirect(url(week, dept, error ? `erreur=${enc(error.message)}` : "ok=postes"));
}

/** Affecte un poste sur une plage de dates (jours cochés). Les refus et avertissements sont renvoyés à l'écran. */
export async function assign(week: string, dept: string, f: FormData) {
  await requireRole([...ROLES]);
  const supabase = await createClient();
  const emp = str(f.get("employee")), shift = str(f.get("shift")), from = str(f.get("from")), to = str(f.get("to")) ?? from;
  if (!emp || !shift || !from) redirect(url(week, dept, `erreur=${enc("Choisissez l'agent, le poste et la date.")}`));
  const days = f.getAll("dow").map(Number);
  const errs: string[] = [], warns: string[] = [];
  let ok = 0;
  for (let d = from!, i = 0; d <= to! && i < 62; d = addDays(d, 1), i++) {
    const dow = (new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7;
    if (days.length && !days.includes(dow)) continue;
    const { data, error } = await supabase.rpc("assign_shift", { p_employee: emp, p_date: d, p_shift: shift, p_department: dept, p_note: str(f.get("note")), p_force_reason: str(f.get("force")) });
    if (error) errs.push(`${d.slice(8, 10)}/${d.slice(5, 7)} : ${error.message}`);
    else { ok++; for (const w of (data as { warnings: string[] }).warnings ?? []) warns.push(`${d.slice(8, 10)}/${d.slice(5, 7)} : ${w}`); }
  }
  revalidatePath("/rh/planning");
  const q = [`ok=affecte&n=${ok}`, errs.length ? `refus=${enc(errs.slice(0, 8).join("\n"))}` : "", warns.length ? `avert=${enc(warns.slice(0, 8).join("\n"))}` : ""].filter(Boolean).join("&");
  redirect(url(week, dept, q));
}

export async function unassign(week: string, dept: string, id: string) {
  await requireRole([...ROLES]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("remove_shift", { p_id: id });
  revalidatePath("/rh/planning");
  redirect(url(week, dept, error ? `erreur=${enc(error.message)}` : "ok=retire"));
}

export async function copyWeek(week: string, dept: string) {
  await requireRole([...ROLES]);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("copy_roster_week", { p_department: dept, p_from: addDays(week, -7), p_to: week });
  if (error) redirect(url(week, dept, `erreur=${enc(error.message)}`));
  const r = data as { copiees: number; ignorees: number };
  revalidatePath("/rh/planning");
  redirect(url(week, dept, `ok=copie&n=${r.copiees}&ign=${r.ignorees}`));
}

export async function saveNeed(week: string, dept: string, shift: string, f: FormData) {
  await requireRole([...ROLES]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_staffing_need", { p_department: dept, p_shift: shift, p_min: Number(f.get("min")) || 0 });
  redirect(url(week, dept, error ? `erreur=${enc(error.message)}` : "ok=effectif"));
}

export async function saveShiftType(week: string, dept: string, f: FormData) {
  await requireRole([...ROLES]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("save_shift_type", {
    p_code: str(f.get("code")) ?? "", p_label: str(f.get("label")) ?? "", p_start: str(f.get("start")) ?? "08:00", p_hours: Number(String(f.get("hours")).replace(",", ".")),
    p_on_call: f.get("on_call") === "1", p_color: str(f.get("color")), p_active: f.get("active") !== "0",
  });
  redirect(url(week, dept, error ? `erreur=${enc(error.message.includes("check") ? "Code (1 à 3 lettres majuscules) ou durée (1 à 24 h) invalide." : error.message)}` : "ok=postes"));
}
