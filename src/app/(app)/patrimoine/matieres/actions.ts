"use server";

import { redirect } from "next/navigation";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export async function recordCount(id: string, form: FormData) {
  await requireRole(["admin", "technique", "comptable"]);
  const db = await createClient();
  const { error } = await db.rpc("record_equipment_count", {
    p_equipment: id, p_found: form.get("found") === "oui",
    p_location: String(form.get("location") ?? ""), p_note: String(form.get("note") ?? ""),
  });
  redirect(`/patrimoine/matieres?${new URLSearchParams({ equipement: id, ...(error ? { erreur: error.message } : { ok: "1" }) })}`);
}
