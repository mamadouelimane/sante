"use server";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { codeHash, formatCode, newCode } from "@/lib/portal";

export type EnableState = { code?: string; error?: string; sms?: boolean } | null;
const ROLES = ["admin", "accueil", "medecin", "infirmier", "caisse"] as const;

/** Génère un code, n'en garde que l'empreinte ; le code est affiché une seule fois. */
export async function enablePortal(patientId: string, _prev: EnableState, f: FormData): Promise<EnableState> {
  await requireRole([...ROLES]);
  const code = newCode();
  const sms = f.get("sms") === "on";
  const h = await headers();
  const base = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
  const supabase = await createClient();
  const { data: c } = await supabase.from("clinics").select("name").single();
  const body = sms ? `${c?.name ?? "Votre établissement"} : votre accès à votre dossier en ligne. Site : ${base}/portail ; code : ${formatCode(code)}. Ne le communiquez à personne.` : null;
  const { error } = await supabase.rpc("portal_enable", { p_patient: patientId, p_code_hash: codeHash(code), p_sms_body: body });
  if (error) return { error: error.message };
  revalidatePath(`/patients/${patientId}/portail`);
  return { code: formatCode(code), sms };
}

export async function revokePortal(patientId: string) {
  await requireRole([...ROLES]);
  const supabase = await createClient();
  await supabase.rpc("portal_revoke", { p_patient: patientId });
  revalidatePath(`/patients/${patientId}/portail`);
}
