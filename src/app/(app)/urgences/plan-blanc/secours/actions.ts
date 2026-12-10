"use server";

import { redirect } from "next/navigation";
import { str } from "@/lib/format";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export async function recoverPaperEntry(form: FormData) {
  await requireRole(["admin", "direction", "medecin", "infirmier"]);
  const time = str(form.get("at"));
  const stamp = time && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(time) ? new Date(`${time}:00Z`) : null;
  const db = await createClient();
  const { data, error } = await db.rpc("recover_crisis_paper_entry", {
    p_event: str(form.get("event")), p_reference: str(form.get("reference")), p_kind: str(form.get("kind")),
    p_at: stamp && Number.isFinite(stamp.getTime()) && stamp.toISOString().slice(0, 16) === time ? stamp.toISOString() : null,
    p_entry: str(form.get("entry")),
  });
  redirect(`/urgences/plan-blanc/secours?${new URLSearchParams(error ? { erreur: error.message } : { ok: String(data) })}#reprise`);
}
