"use server";

import { redirect } from "next/navigation";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export async function saveSafetyReview(source: string, id: string, form: FormData) {
  await requireRole(["admin", "technique", "qualite"]);
  const db = await createClient();
  const text = String(form.get("action") ?? "").trim();
  const result = source === "verification"
    ? await db.rpc("verify_hotel_safety_review", { p_id: id, p_evidence: text })
    : await db.rpc("record_hotel_safety_review", { p_source: source, p_id: id, p_action: text });
  const target = form.get("vue") === "linge" ? "linge" : "cuisine";
  redirect(`/restauration/securite?${new URLSearchParams({ vue: target, ...(result.error ? { erreur: result.error.message } : { ok: "1" }) })}`);
}
