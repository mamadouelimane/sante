"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";

const enc = encodeURIComponent;
export async function setDiet(admission: string, ward: string, f: FormData) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_diet", { p_admission: admission, p_diet: String(f.get("diet") ?? "normal"), p_note: str(f.get("note")) });
  revalidatePath("/restauration");
  redirect(`/restauration?unite=${ward}&${error ? "erreur=" + enc(error.message) : "ok=regime"}`);
}
export async function serveMeal(ward: string, meal: string) {
  await requireRole(["admin", "infirmier", "technique"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("serve_meal", { p_ward: ward, p_meal: meal, p_note: null });
  revalidatePath("/restauration");
  redirect(`/restauration?unite=${ward}&${error ? "erreur=" + enc(error.message) : "ok=servi"}`);
}
