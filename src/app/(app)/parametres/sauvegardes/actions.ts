"use server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";

type Run = { kind: "sauvegarde" | "test_restauration"; ok: boolean; total_rows: number; manifest: Record<string, number>; sha256: string | null; size_bytes: number | null; backup_created_at?: string | null; note?: string | null };

export async function recordBackupRun(run: Run) {
  const staff = await requireRole(["admin"]);
  const supabase = await createClient();
  const manifest = Object.fromEntries(Object.entries(run.manifest ?? {}).filter(([k, v]) => /^[a-z_0-9]{1,40}$/.test(k) && Number.isFinite(v)).slice(0, 400));
  const { error } = await supabase.from("backup_runs").insert({
    clinic_id: staff.clinic_id, kind: run.kind === "test_restauration" ? "test_restauration" : "sauvegarde", ok: !!run.ok,
    total_rows: Math.max(0, Math.floor(run.total_rows || 0)), manifest, sha256: run.sha256?.slice(0, 64) ?? null,
    size_bytes: run.size_bytes ?? null, backup_created_at: run.backup_created_at ?? null, note: run.note?.slice(0, 500) ?? null, created_by: staff.id,
  });
  if (!error) await supabase.rpc("log_access", { p_patient: null, p_resource: run.kind === "sauvegarde" ? "sauvegarde_complete" : "test_restauration", p_resource_id: null });
  revalidatePath("/parametres/sauvegardes");
  return { ok: !error, error: error?.message };
}
