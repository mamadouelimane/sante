"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { ALL_ROLES, type Role } from "@/lib/types";

/** Établissement de démonstration : change le rôle du compte connecté pour visiter l'application. */
export async function switchDemoRole(f: FormData) {
  const role = String(f.get("role")) as Role;
  if (!ALL_ROLES.includes(role)) redirect("/");
  const supabase = await createClient();
  const { error } = await supabase.rpc("demo_switch_role", { p_role: role });
  if (error) redirect(`/?erreur=${encodeURIComponent(error.message)}`);
  revalidatePath("/", "layout");
  redirect("/");
}
