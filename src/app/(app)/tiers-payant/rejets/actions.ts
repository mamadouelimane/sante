"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";

export async function resolveRejection(invoice: string, outcome: "renvoyee" | "patient", f: FormData) {
  await requireRole(["admin", "caisse"]);
  const { error } = await (await createClient()).rpc("claim_rejection_resolve", { p_invoice: invoice, p_outcome: outcome, p_note: str(f.get("note")) });
  revalidatePath("/tiers-payant/rejets"); revalidatePath("/tiers-payant");
  redirect(`/tiers-payant/rejets?${error ? `erreur=${encodeURIComponent(error.message)}` : `ok=${outcome}`}`);
}
