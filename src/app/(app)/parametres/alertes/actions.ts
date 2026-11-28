"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";

const P = "/parametres/alertes";

/** Niveau d'un type d'alerte pour l'établissement (ou retour au réglage par défaut). */
export async function saveAlertRule(f: FormData) {
  await requireRole(["admin"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_alert_rule", { p_prefix: String(f.get("prefix") ?? "").trim(), p_level: String(f.get("level") ?? ""), p_note: String(f.get("note") ?? "") });
  revalidatePath(P);
  redirect(`${P}?${error ? `erreur=${encodeURIComponent(error.message)}` : "ok=1"}`);
}
