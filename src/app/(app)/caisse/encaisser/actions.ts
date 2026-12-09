"use server";

import { redirect } from "next/navigation";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export async function collectInvoices(patient: string, request: string, form: FormData) {
  await requireRole(["admin", "accueil", "caisse"]);
  const back = (error: string): never => redirect(`/caisse/encaisser?${new URLSearchParams({ patient, erreur: error })}`);
  const lines: { invoice_id: string; amount: number }[] = [];
  for (const [key, value] of form.entries()) {
    if (!key.startsWith("invoice_") || !String(value).trim() || value === "0") continue;
    if (!/^[1-9]\d{0,9}$/.test(String(value)) || Number(value) > 2147483647) back("Saisissez un montant entier positif en FCFA.");
    lines.push({ invoice_id: key.slice(8), amount: Number(value) });
  }
  if (!lines.length) back("Indiquez le montant à affecter à au moins une facture.");
  const db = await createClient();
  const { data, error } = await db.rpc("collect_patient_invoices", {
    p_patient: patient, p_request: request, p_method: String(form.get("method")),
    p_reference: String(form.get("reference") ?? "").trim() || null, p_lines: lines,
  });
  if (error) back(error.message);
  redirect(`/caisse/encaisser/${data}`);
}
