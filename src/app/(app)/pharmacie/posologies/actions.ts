"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";

const n = (v: FormDataEntryValue | null) => { const x = Number(String(v ?? "").replace(",", ".")); return String(v ?? "").trim() && Number.isFinite(x) ? x : null; };
const back = (q: string): never => redirect(`/pharmacie/posologies?${q}`);

export async function saveRule(dciKey: string, label: string, route: string, f: FormData) {
  await requireRole(["admin", "pharmacie"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("save_dose_rule", {
    p_dci_key: dciKey, p_label: label, p_route: route, p_min: n(f.get("min")), p_max: n(f.get("max")), p_max_day: n(f.get("max_day")),
    p_max_dose: n(f.get("max_dose")), p_max_mg_day: n(f.get("max_mg_day")), p_min_age: n(f.get("min_age")), p_note: str(f.get("note")), p_active: f.get("active") === "1",
  });
  if (error) back(`erreur=${encodeURIComponent(error.message)}`);
  revalidatePath("/pharmacie/posologies");
  back(`ok=enregistree&r=${dciKey}`);
}

export async function resetRule(dciKey: string, route: string) {
  await requireRole(["admin", "pharmacie"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("reset_dose_rule", { p_dci_key: dciKey, p_route: route });
  if (error) back(`erreur=${encodeURIComponent(error.message)}`);
  revalidatePath("/pharmacie/posologies");
  back("ok=reference");
}
