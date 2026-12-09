"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str, toInt } from "@/lib/format";

/** Remise d'espèces au coffre pendant le poste : le tiroir s'allège, la clôture en tient compte. */
export async function dropCash(session: string, f: FormData) {
  await requireRole(["admin", "direction"]);
  const { error } = await (await createClient()).rpc("cash_drop", { p_session: session, p_amount: toInt(f.get("amount")), p_note: str(f.get("note")) });
  revalidatePath("/caisse/supervision");
  redirect(`/caisse/supervision?${error ? `erreur=${encodeURIComponent(error.message)}` : "ok=remise"}`);
}

export async function reviewCashDay(day: string, approve: boolean, form: FormData) {
  await requireRole(["admin", "direction"]);
  const { error } = await (await createClient()).rpc("review_cash_day", {
    p_day: day, p_approve: approve, p_note: str(form.get("note")),
  });
  redirect(`/caisse/supervision?${new URLSearchParams({ jour: day, ...(error ? { erreur: error.message } : { ok: "visa" }) })}`);
}
