"use server";

import { redirect } from "next/navigation";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export async function archiveReconciliation(form: FormData) {
  await requireRole(["admin", "comptable"]);
  const db = await createClient();
  const { data, error } = await db.rpc("save_asset_reconciliation", {
    p_note: String(form.get("note") ?? "").trim(),
  });
  redirect(`/comptabilite/immobilisations/rapprochement?${new URLSearchParams(error ? { erreur: error.message } : { arrete: String(data) })}`);
}
