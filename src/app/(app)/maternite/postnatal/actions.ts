"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";

export async function remindPostnatal(pregnancy: string, contact: string) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const { error } = await (await createClient()).rpc("postnatal_remind", { p_pregnancy: pregnancy, p_contact: contact });
  revalidatePath("/maternite/postnatal");
  redirect(`/maternite/postnatal?${error ? `erreur=${encodeURIComponent(error.message)}` : "ok=relance"}#g-${pregnancy}`);
}
