"use server";

import { redirect } from "next/navigation";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

const PAGE = "/securite/preuves";

export async function recordRecoveryExercise(form: FormData) {
  await requireRole(["admin", "direction"]);
  const restore = String(form.get("restore") ?? "").trim();
  const loss = String(form.get("loss") ?? "").trim();
  if (![restore, loss].every((value) => /^[0-9]{1,6}$/.test(value) && Number(value) <= 525600)) {
    redirect(`${PAGE}?erreur=${encodeURIComponent("Indiquez les durées mesurées en minutes.")}`);
  }
  const db = await createClient();
  const { error } = await db.rpc("record_security_recovery_exercise", {
    p_on: String(form.get("date") ?? ""), p_restore: Number(restore), p_loss: Number(loss),
    p_outcome: String(form.get("outcome") ?? ""), p_reference: String(form.get("reference") ?? ""),
  });
  redirect(error ? `${PAGE}?erreur=${encodeURIComponent(error.message)}` : `${PAGE}?ok=1`);
}
