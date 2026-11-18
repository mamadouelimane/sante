import { createClient } from "./supabase/server";
import type { PayerOpt } from "@/app/(app)/patients/patient-form";

export async function getPayers(): Promise<PayerOpt[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("payers").select("id, name, kind, rate").eq("active", true).order("name");
  return data ?? [];
}

export type TariffOpt = { id: string; name: string; coefficient: number; is_default: boolean };
export async function getTariffCategories(): Promise<TariffOpt[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("tariff_categories").select("id, name, coefficient, is_default").eq("active", true).order("coefficient", { ascending: false });
  return data ?? [];
}

/** Droits du patient : couverts, expirés ou absents. */
export function rightsState(p: { payer_id: string | null; rights_until: string | null }) {
  if (!p.payer_id) return "aucun" as const;
  if (p.rights_until && p.rights_until < new Date().toISOString().slice(0, 10)) return "expires" as const;
  return "ouverts" as const;
}

/** Trace la consultation d'un dossier (journal des accès, une ligne par 10 minutes). */
export async function logAccess(patientId: string, resource: string, resourceId?: string) {
  const supabase = await createClient();
  await supabase.rpc("log_access", { p_patient: patientId, p_resource: resource, p_resource_id: resourceId ?? null });
}
