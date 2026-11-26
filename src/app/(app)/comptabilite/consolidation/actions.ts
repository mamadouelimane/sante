"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";

const back = (q: string) => redirect(`/comptabilite/consolidation?${q}`);
const err = (m: string) => back(`erreur=${encodeURIComponent(m)}`);

export async function createGroup(f: FormData) {
  await requireRole(["admin"]);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_clinic_group", { p_name: String(f.get("name") ?? "") });
  if (error) err(error.message);
  revalidatePath("/comptabilite/consolidation");
  back(`code=${data}`);
}

export async function joinGroup(f: FormData) {
  await requireRole(["admin"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("join_clinic_group", { p_code: String(f.get("code") ?? "") });
  if (error) err(error.message);
  back("ok=rejoint");
}

export async function leaveGroup(groupId: string) {
  await requireRole(["admin"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("leave_clinic_group", { p_group: groupId });
  if (error) err(error.message);
  back("ok=quitte");
}

export async function setViewer(groupId: string, f: FormData) {
  await requireRole(["admin"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_group_viewer", { p_group: groupId, p_profile: String(f.get("profile_id") ?? ""), p_on: f.get("on") === "1" });
  if (error) err(error.message);
  back(`groupe=${groupId}&ok=lecteur`);
}
