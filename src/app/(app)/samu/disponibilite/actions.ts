"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";

export async function setAvailable(amb: string, available: boolean, f: FormData) {
  await requireRole(["admin", "medecin", "infirmier", "direction"]);
  const { error } = await (await createClient()).rpc("ambulance_set_available", { p_amb: amb, p_available: available, p_reason: str(f.get("reason")) });
  revalidatePath("/samu/disponibilite"); revalidatePath("/samu");
  redirect(`/samu/disponibilite?${error ? `erreur=${encodeURIComponent(error.message)}` : `ok=${available ? "dispo" : "indispo"}`}`);
}
