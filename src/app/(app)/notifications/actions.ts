"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getStaff } from "@/lib/session";

export async function acknowledge(id: string) {
  await getStaff();
  const supabase = await createClient();
  const now = new Date().toISOString();
  await supabase.from("notifications").update({ read_at: now, acknowledged_at: now }).eq("id", id);
  revalidatePath("/", "layout");
  redirect("/notifications?ok=1");
}

export async function readAll() {
  await getStaff();
  const supabase = await createClient();
  await supabase.from("notifications").update({ read_at: new Date().toISOString() }).is("read_at", null).neq("level", "critical");
  revalidatePath("/", "layout");
  redirect("/notifications");
}
