"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";

export async function saveKmc(f: FormData) {
  const staff = await requireRole(["admin", "medecin"]);
  const n = (k: string) => { const v = str(f.get(k)); return v ? Number(v.replace(",", ".")) : null; };
  const { error } = await (await createClient()).from("kmc_settings").upsert({ clinic_id: staff.clinic_id, min_weight_g: n("min_weight_g"), min_gain_gkgd: n("min_gain_gkgd"), min_hours: n("min_hours"), followup_days: n("followup_days"), updated_at: new Date().toISOString() });
  revalidatePath("/maternite/kangourou");
  redirect(`/maternite/kangourou?${error ? `erreur=${encodeURIComponent("Valeurs hors limites")}` : "ok=1"}`);
}
