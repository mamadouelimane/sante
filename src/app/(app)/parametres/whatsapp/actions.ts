"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { handleBot } from "@/lib/whatsapp-bot";
import { phoneKey } from "@/lib/ussd";

export async function saveWhatsapp(f: FormData) {
  const staff = await requireRole(["admin"]);
  const id = String(f.get("phone_id") ?? "").replace(/\D/g, "") || null;
  const supabase = await createClient();
  const { error } = await supabase.from("clinics").update({ whatsapp_phone_id: id }).eq("id", staff.clinic_id);
  revalidatePath("/parametres/whatsapp");
  redirect(`/parametres/whatsapp?${error ? `erreur=${encodeURIComponent(error.message.includes("duplicate") ? "Ce numéro WhatsApp est déjà relié à un autre établissement." : error.message)}` : "ok=1"}`);
}

/** Essai de l'assistant sans WhatsApp : même moteur, conversation marquée « simulation ». */
export async function simulateBot(f: FormData) {
  const staff = await requireRole(["admin", "accueil", "direction"]);
  const phone = String(f.get("phone") ?? "");
  const text = String(f.get("text") ?? "").trim();
  if (phoneKey(phone).length !== 9 || !text) redirect("/parametres/whatsapp?erreur=" + encodeURIComponent("Numéro (9 chiffres) et message obligatoires."));
  await handleBot(createServiceClient(), staff.clinic_id, phone, text, "simulation");
  redirect(`/parametres/whatsapp?tel=${phoneKey(phone)}`);
}
