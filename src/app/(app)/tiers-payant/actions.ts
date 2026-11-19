"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str, toInt } from "@/lib/format";

const enc = encodeURIComponent;

export async function createBatch(payerId: string) {
  await requireRole(["admin", "caisse"]);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_claim_batch", { p_payer: payerId });
  if (error) redirect(`/tiers-payant?erreur=${enc(error.message)}`);
  revalidatePath("/tiers-payant");
  redirect(`/tiers-payant/${data}?ok=cree`);
}

/** Bordereau après contrôle : les factures cochées sont écartées et restent à transmettre. */
export async function createCheckedBatch(payerId: string, f: FormData) {
  await requireRole(["admin", "caisse"]);
  const supabase = await createClient();
  const exclude = f.getAll("exclude").map(String);
  const { data, error } = await supabase.rpc("create_claim_batch", { p_payer: payerId, p_exclude: exclude });
  if (error) redirect(`/tiers-payant/controle?payeur=${payerId}&erreur=${enc(error.message)}`);
  revalidatePath("/tiers-payant");
  redirect(`/tiers-payant/${data}?ok=cree${exclude.length ? `&ecartees=${exclude.length}` : ""}`);
}

export async function markSent(batchId: string) {
  await requireRole(["admin", "caisse"]);
  const supabase = await createClient();
  await supabase.from("claim_batches").update({ status: "envoyee", sent_at: new Date().toISOString() }).eq("id", batchId).eq("status", "preparee");
  redirect(`/tiers-payant/${batchId}?ok=envoye`);
}

export async function settleBatch(batchId: string, f: FormData) {
  await requireRole(["admin", "caisse"]);
  const supabase = await createClient();
  const rejected = f.getAll("rejected").map(String);
  const amountRaw = str(f.get("amount"));
  const { error } = await supabase.rpc("settle_claim_batch", {
    p_batch: batchId, p_amount: amountRaw === null ? null : toInt(amountRaw), p_reference: str(f.get("reference")),
    p_rejected: rejected, p_reason: str(f.get("reason")),
  });
  if (error) redirect(`/tiers-payant/${batchId}?erreur=${enc(error.message)}`);
  revalidatePath("/tiers-payant");
  redirect(`/tiers-payant/${batchId}?ok=regle`);
}
