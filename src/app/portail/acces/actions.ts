"use server";
import { redirect } from "next/navigation";
import { createServiceClient } from "@/lib/supabase/server";
import { portalSession } from "@/lib/portal";

/** Le patient signale un accès qu'il ne s'explique pas : la direction doit lui répondre. */
export async function reportAccess(accessId: string, f: FormData) {
  const s = await portalSession();
  if (!s) redirect("/portail?erreur=session");
  const db = createServiceClient();
  const { data: a } = await db.from("access_log").select("id, patient_id, clinic_id").eq("id", accessId).maybeSingle();
  if (!a || a.patient_id !== s.patient_id) redirect("/portail/acces?erreur=introuvable");
  const note = String(f.get("note") ?? "").trim().slice(0, 500) || null;
  const { error } = await db.from("patient_access_reports").insert({ clinic_id: a.clinic_id, patient_id: s.patient_id, access_id: a.id, note });
  redirect(error ? "/portail/acces?erreur=deja" : "/portail/acces?ok=signale");
}
