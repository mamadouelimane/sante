"use server";
import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/session";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { BUCKET, runAutoBackup } from "@/lib/auto-backup";

export async function saveBackupKey(pub: Record<string, string>, fingerprint: string) {
  await requireRole(["admin"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_backup_public_key", { p_key: pub, p_fingerprint: fingerprint });
  revalidatePath("/parametres/sauvegardes");
  return { ok: !error, error: error?.message };
}

export async function backupNow() {
  const me = await requireRole(["admin"]);
  const r = await runAutoBackup(createServiceClient(), me.clinic_id);
  revalidatePath("/parametres/sauvegardes");
  return r;
}

/** Contenu chiffré d'une archive de l'établissement (base64), pour la tester ou la télécharger sur le poste. */
export async function archiveData(id: string) {
  const me = await requireRole(["admin"]);
  const supabase = await createClient();
  const { data: a } = await supabase.from("backup_archives").select("id, storage, created_at").eq("id", id).maybeSingle();
  if (!a) return { error: "Archive introuvable." };
  if (a.storage === "base") {
    const { data, error } = await supabase.rpc("backup_archive_data", { p_id: id });
    return error ? { error: error.message } : { data: data as string };
  }
  const admin = createServiceClient();
  const { data: row } = await admin.from("backup_archives").select("path, clinic_id").eq("id", id).maybeSingle();
  if (!row?.path || row.clinic_id !== me.clinic_id) return { error: "Archive introuvable." };
  const { data: blob, error } = await admin.storage.from(BUCKET).download(row.path);
  if (error || !blob) return { error: error?.message ?? "Téléchargement impossible." };
  return { data: Buffer.from(await blob.arrayBuffer()).toString("base64") };
}
