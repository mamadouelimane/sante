"use server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

/** Remet la démonstration au propre : journée fraîche, veille close, alertes anciennes soldées. */
export async function prepareDemo(): Promise<void> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("prepare_demo_day", { p_clinic: null, p_force: true });
  if (error) redirect(`/visite-guidee?erreur=${encodeURIComponent(error.message)}`);
  redirect(`/visite-guidee?prete=${(data as number) ?? 0}`);
}
