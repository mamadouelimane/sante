import { createHash } from "node:crypto";
import { createServiceClient } from "@/lib/supabase/server";

/** Établissement correspondant à la clé PACS présentée (en-tête X-PACS-Key), si le connecteur est actif. */
export async function clinicForPacsKey(key: string | null) {
  if (!key) return null;
  const db = createServiceClient();
  const { data } = await db.from("pacs_settings").select("clinic_id, mode").eq("key_hash", createHash("sha256").update(key).digest("hex")).maybeSingle();
  return data?.mode === "actif" ? data.clinic_id as string : null;
}
export const viewerLink = (template: string | null | undefined, study: string | null | undefined) =>
  template && study ? template.replace("{study}", encodeURIComponent(study)) : null;
