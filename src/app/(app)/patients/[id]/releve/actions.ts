"use server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";

/** Envoie au patient (ou à son responsable légal) son solde par SMS/WhatsApp, avec le lien de l'espace patient. */
export async function sendStatement(patientId: string) {
  await requireRole(["admin", "caisse", "comptable", "accueil"]);
  const h = await headers();
  const base = process.env.NEXT_PUBLIC_SITE_URL ?? `https://${h.get("host")}`;
  const supabase = await createClient();
  const { error } = await supabase.rpc("queue_statement", { p_patient: patientId, p_link: `${base}/portail` });
  if (error) redirect(`/patients/${patientId}/releve?erreur=${encodeURIComponent(error.message)}`);
  redirect(`/patients/${patientId}/releve?ok=envoye`);
}
