"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { toInt } from "@/lib/format";

const back = (q: string) => redirect(`/controle-interne?${q}`);

export async function runControls() {
  const staff = await requireRole(["admin", "direction", "comptable"]);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("run_internal_controls", { p_clinic: staff.clinic_id });
  if (error) back(`erreur=${encodeURIComponent(error.message)}`);
  revalidatePath("/controle-interne");
  back(`nouvelles=${data ?? 0}`);
}

export async function resolveAlert(id: string, f: FormData) {
  await requireRole(["admin", "direction"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("resolve_control_alert", { p_id: id, p_status: String(f.get("status") ?? ""), p_resolution: String(f.get("resolution") ?? "") });
  if (error) back(`erreur=${encodeURIComponent(error.message)}`);
  revalidatePath("/controle-interne");
  back("ok=1");
}

export async function saveControlSettings(f: FormData) {
  const staff = await requireRole(["admin"]);
  const supabase = await createClient();
  const { error } = await supabase.from("control_settings").upsert({
    clinic_id: staff.clinic_id, enabled: f.get("enabled") === "on",
    discount_pct: Math.min(100, Math.max(1, toInt(f.get("discount_pct"), 20))), discount_repeat: Math.min(100, Math.max(2, toInt(f.get("discount_repeat"), 5))),
    cash_gap: Math.max(0, toInt(f.get("cash_gap"), 5000)), big_amount: Math.max(0, toInt(f.get("big_amount"), 500000)), updated_at: new Date().toISOString(),
  });
  if (error) back(`erreur=${encodeURIComponent(error.message)}`);
  back("reglages=1");
}
