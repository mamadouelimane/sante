"use server";

import { sha256 } from "@/lib/portal";
import { createServiceClient } from "@/lib/supabase/server";

type SharedAppointment = { start_at: string; end_at: string; department: string | null; establishment: string };
export async function readDelegation(_previous: { appointment?: SharedAppointment; error?: boolean }, form: FormData): Promise<{ appointment?: SharedAppointment; error?: boolean }> {
  const code = String(form.get("code") ?? "").replace(/[\s-]/g,"").toUpperCase();
  if (!/^[A-F0-9]{32}$/.test(code)) return { error: true };
  const { data, error } = await createServiceClient().rpc("portal_read_delegated_appointment", { p_code_hash: sha256(code) });
  return error || !data?.[0] ? { error: true } : { appointment: data[0] as SharedAppointment };
}
