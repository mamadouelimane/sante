"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getStaff, getWorkspaceContext } from "@/lib/session";
import { UX_TASK, UX_TASK_MAX_MS, type UxTask } from "@/lib/ux-tasks";

/** Temps et clics d'une tâche clé (anonyme : rôle, espace, style et densité seulement). */
export async function recordTask(task: UxTask, ms: number, clicks: number) {
  if (!UX_TASK.has(task) || !Number.isFinite(ms) || ms < 500 || ms > UX_TASK_MAX_MS) return;
  const staff = await getStaff();
  const { active, style, density } = await getWorkspaceContext(staff);
  const supabase = await createClient();
  await supabase.rpc("record_task_timing", { p_task: task, p_ms: Math.round(ms), p_clicks: Math.max(0, Math.round(clicks)), p_workspace: active?.key ?? null, p_style: style, p_density: density });
}

/** Alerte critique : « Je prends en charge » — acquittée, puis ouverture de l'écran concerné. */
export async function takeCritical(id: string) {
  await getStaff();
  const supabase = await createClient();
  const now = new Date().toISOString();
  const { data } = await supabase.from("notifications").update({ read_at: now, acknowledged_at: now }).eq("id", id).select("link").maybeSingle();
  revalidatePath("/", "layout");
  const link = data?.link && data.link.startsWith("/") && !data.link.startsWith("//") ? data.link : "/notifications";
  redirect(link);
}

/** Alerte critique : « Me le rappeler dans 15 minutes » — l'alerte reste non acquittée et réapparaît. */
export async function snoozeCritical(id: string) {
  await getStaff();
  const supabase = await createClient();
  await supabase.from("notifications").update({ snoozed_until: new Date(Date.now() + 15 * 60_000).toISOString() }).eq("id", id);
  revalidatePath("/", "layout");
}
