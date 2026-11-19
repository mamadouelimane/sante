"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str, toInt } from "@/lib/format";

const back = (path: string, q: string): never => redirect(`${path}${path.includes("?") ? "&" : "?"}${q}`);

export async function receiveDeposit(patientId: string, f: FormData) {
  await requireRole(["admin", "caisse"]);
  const supabase = await createClient();
  const path = `/patients/${patientId}/avances`;
  const { data, error } = await supabase.rpc("receive_deposit", {
    p_patient: patientId, p_kind: String(f.get("kind") ?? "caution"), p_amount: toInt(f.get("amount")), p_method: String(f.get("method") ?? "especes"),
    p_reference: str(f.get("reference")), p_admission: str(f.get("admission_id")), p_notes: str(f.get("notes")),
  });
  if (error) back(path, "erreur=" + encodeURIComponent(error.message));
  revalidatePath(path);
  back(path, `ok=recue&avance=${data}`);
}

export async function applyDeposit(depositId: string, from: string, f: FormData) {
  await requireRole(["admin", "caisse"]);
  const supabase = await createClient();
  const amount = str(f.get("amount"));
  const { data, error } = await supabase.rpc("apply_deposit", { p_deposit: depositId, p_invoice: str(f.get("invoice_id")), p_amount: amount ? toInt(amount) : null });
  if (error) back(from, "erreur=" + encodeURIComponent(error.message));
  revalidatePath(from);
  back(from, `ok=imputee&montant=${data}`);
}

export async function refundDeposit(depositId: string, from: string, f: FormData) {
  await requireRole(["admin", "caisse"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("refund_deposit", { p_deposit: depositId, p_amount: toInt(f.get("amount")), p_method: String(f.get("method") ?? "especes"), p_reference: str(f.get("reference")) });
  if (error) back(from, "erreur=" + encodeURIComponent(error.message));
  revalidatePath(from);
  back(from, "ok=remboursee");
}

export async function createCreditNote(invoiceId: string, f: FormData) {
  await requireRole(["admin", "caisse"]);
  const supabase = await createClient();
  const path = `/factures/${invoiceId}`;
  const { error } = await supabase.rpc("create_credit_note", { p_invoice: invoiceId, p_amount: toInt(f.get("amount")), p_reason: str(f.get("reason")) ?? "" });
  if (error) back(path, "erreur=" + encodeURIComponent(error.message));
  revalidatePath(path);
  back(path, "ok=avoir");
}
