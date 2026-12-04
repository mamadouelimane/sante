"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { ACCOUNTING } from "@/lib/types";

export async function saveAnnexText(year: number, key: string, f: FormData) {
  const staff = await requireRole(ACCOUNTING);
  const supabase = await createClient();
  const body = String(f.get("body") ?? "").slice(0, 20000);
  const { error } = await supabase.from("annex_texts").upsert({ clinic_id: staff.clinic_id, year, key, body, updated_by: staff.id, updated_at: new Date().toISOString() }, { onConflict: "clinic_id,year,key" });
  revalidatePath("/comptabilite/annexes");
  redirect(`/comptabilite/annexes?annee=${year}&${error ? `erreur=${encodeURIComponent(error.message)}` : `ok=${key}`}#${key}`);
}
