"use server";

import { redirect } from "next/navigation";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export async function saveAutopsy(form: FormData) {
  await requireRole(["admin", "medecin"]);
  const db = await createClient();
  const value = (key: string) => String(form.get(key) ?? "").trim() || null;
  const { error } = await db.rpc("manage_mortuary_autopsy", {
    p_stay: value("stay"), p_kind: value("kind"), p_authorization: value("authorization"),
    p_date: value("date"), p_outcome: value("outcome"), p_reference: value("reference"),
  });
  redirect(`/morgue/autopsies?${new URLSearchParams(error ? { erreur: error.message } : { ok: "1" })}`);
}
