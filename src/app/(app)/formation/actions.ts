"use server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getStaff } from "@/lib/session";
import { PATHS } from "@/lib/training";

/** Étape cochée par l'agent (ou ouverture de l'aide). */
export async function markStep(step: string) {
  const staff = await getStaff();
  if (!PATHS[staff.role]?.some((s) => s.key === step)) return;
  const supabase = await createClient();
  await supabase.from("training_progress").upsert({ step, source: "manuel" }, { onConflict: "user_id,step", ignoreDuplicates: true });
  revalidatePath("/formation");
}

export async function unmarkStep(step: string) {
  await getStaff();
  const supabase = await createClient();
  await supabase.from("training_progress").delete().eq("step", step).eq("source", "manuel");
  revalidatePath("/formation");
}
