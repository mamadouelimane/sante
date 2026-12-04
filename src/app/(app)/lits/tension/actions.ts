"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";

const msg = (s: string) => encodeURIComponent(s);
const n = (f: FormData, k: string) => { const v = String(f.get(k) ?? "").trim(); return v === "" ? null : Number(v); };

export async function saveTensionSettings(f: FormData) {
  const staff = await requireRole(["admin", "direction"]);
  const supabase = await createClient();
  const { error } = await supabase.from("hospital_tension_settings").upsert({ clinic_id: staff.clinic_id, enabled: f.get("enabled") === "on", vigilance_pct: n(f, "vigilance_pct"), tension_pct: n(f, "tension_pct"), crisis_pct: n(f, "crisis_pct"), waiting_tension: n(f, "waiting_tension"), updated_at: new Date().toISOString() }, { onConflict: "clinic_id" });
  if (error) redirect(`/lits/tension?erreur=${msg("Seuils incohérents : vigilance < tension < crise, entre 1 et 200 %.")}`);
  revalidatePath("/lits/tension"); redirect("/lits/tension?ok=1");
}
export async function declareTension(f: FormData) {
  const staff = await requireRole(["admin", "direction", "medecin", "infirmier"]);
  const supabase = await createClient();
  const { error } = await supabase.from("hospital_tension_log").insert({ clinic_id: staff.clinic_id, level: String(f.get("level")), occupancy_pct: n(f, "occupancy_pct"), free_beds: n(f, "free_beds"), waiting: n(f, "waiting"), measures: f.getAll("measures").map(String), notes: str(f.get("notes")) });
  if (error) redirect(`/lits/tension?erreur=${msg(error.message)}`);
  revalidatePath("/lits/tension"); redirect("/lits/tension?ok=1");
}
