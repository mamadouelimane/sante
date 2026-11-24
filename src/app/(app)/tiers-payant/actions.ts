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

/** Transmission électronique du bordereau à SEN-CSU (simulation ou service national). */
export async function sendToSencsu(batchId: string) {
  await requireRole(["admin", "caisse"]);
  const supabase = await createClient();
  const { getConnector } = await import("@/lib/national");
  const { batchClaims } = await import("@/lib/fhir-claim");
  const { submitBatch } = await import("@/lib/sencsu");
  const c = await getConnector(supabase, "sencsu");
  if (c.mode === "desactive") redirect(`/tiers-payant/${batchId}?erreur=${enc("La transmission à SEN-CSU est désactivée (Paramètres, Connecteurs nationaux).")}`);
  const { bundle, invoices } = await batchClaims(supabase, batchId);
  if (!invoices.length) redirect(`/tiers-payant/${batchId}?erreur=${enc("Bordereau vide.")}`);
  const r = await submitBatch(c, bundle, invoices);
  const { error } = await supabase.rpc("record_claim_submission", { p_batch: batchId, p_mode: c.mode, p_status: r.status, p_reference: r.reference, p_claims: invoices.length,
    p_details: r.details, p_http: r.http, p_error: r.error, p_sha: r.sha });
  if (error) redirect(`/tiers-payant/${batchId}?erreur=${enc(error.message)}`);
  revalidatePath("/tiers-payant");
  redirect(`/tiers-payant/${batchId}?${r.status === "erreur" ? `erreur=${enc(`Transmission échouée : ${r.error}`)}` : `ok=transmis&rejets=${r.details.length}`}`);
}
