"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str, toInt } from "@/lib/format";
import { BILLING } from "@/lib/types";

type Line = { kind: string; ref_id: string | null; label: string; quantity: number; unit_price: number };
const KINDS = new Set(["consultation", "service", "forfait", "examen", "autre"]);
const METHODS = new Set(["especes", "wave", "orange_money", "carte", "assurance", "autre"]);

export async function createInvoice(f: FormData) {
  const staff = await requireRole(BILLING);
  const supabase = await createClient();
  const patient = str(f.get("patient_id"));
  let lines: Line[] = [];
  try {
    lines = (JSON.parse(String(f.get("lines") ?? "[]")) as Line[])
      .filter((l) => KINDS.has(l.kind) && String(l.label ?? "").trim())
      .map((l) => ({
        kind: l.kind, ref_id: l.ref_id || null, label: String(l.label).trim().slice(0, 200),
        quantity: Math.max(1, Math.floor(Number(l.quantity) || 1)), unit_price: Math.max(0, Math.floor(Number(l.unit_price) || 0)),
      }));
  } catch { lines = []; }
  if (!patient || lines.length === 0) redirect(`/factures/nouvelle?patient=${patient ?? ""}&erreur=lignes`);

  const { data: inv, error } = await supabase.from("invoices").insert({
    clinic_id: staff.clinic_id, patient_id: patient, created_by: staff.id,
    discount: Math.max(0, toInt(f.get("discount"))),
    visit_id: str(f.get("visit_id")), lab_order_id: str(f.get("lab_order_id")),
  }).select("id").single();
  if (error) redirect(`/factures/nouvelle?patient=${patient}&erreur=${encodeURIComponent(error.message)}`);

  const { error: e2 } = await supabase.from("invoice_items").insert(lines.map((l) => ({ ...l, invoice_id: inv.id, clinic_id: staff.clinic_id })));
  if (e2) redirect(`/factures/${inv.id}?erreur=${encodeURIComponent(e2.message)}`);

  const pay = toInt(f.get("pay_amount"));
  const method = String(f.get("pay_method") ?? "especes");
  if (pay > 0 && METHODS.has(method)) {
    const { error: e3 } = await supabase.from("payments").insert({
      invoice_id: inv.id, clinic_id: staff.clinic_id, amount: pay, method, reference: str(f.get("pay_reference")), received_by: staff.id,
    });
    if (e3) redirect(`/factures/${inv.id}?erreur=${encodeURIComponent(e3.message)}`);
  }
  redirect(`/factures/${inv.id}?ok=creee`);
}

export async function addPayment(invoiceId: string, f: FormData) {
  const staff = await requireRole(BILLING);
  const supabase = await createClient();
  const method = String(f.get("method") ?? "especes");
  const amount = toInt(f.get("amount"));
  if (amount <= 0 || !METHODS.has(method)) redirect(`/factures/${invoiceId}?erreur=montant`);
  const { error } = await supabase.from("payments").insert({
    invoice_id: invoiceId, clinic_id: staff.clinic_id, amount, method, reference: str(f.get("reference")), received_by: staff.id,
  });
  if (error) redirect(`/factures/${invoiceId}?erreur=${encodeURIComponent(error.message)}`);
  revalidatePath(`/factures/${invoiceId}`);
  redirect(`/factures/${invoiceId}?ok=paiement`);
}

export async function cancelInvoice(invoiceId: string, f: FormData) {
  await requireRole(["admin"]);
  const supabase = await createClient();
  const reason = str(f.get("reason"));
  if (!reason) redirect(`/factures/${invoiceId}?erreur=motif`);
  await supabase.from("invoices").update({ status: "annulee", cancel_reason: reason }).eq("id", invoiceId);
  revalidatePath(`/factures/${invoiceId}`);
  redirect(`/factures/${invoiceId}?ok=annulee`);
}
