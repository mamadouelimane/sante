"use server";

import { redirect } from "next/navigation";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export async function recordQualification(id: string, form: FormData) {
  await requireRole(["admin", "direction"]);
  const db = await createClient();
  const { error } = await db.rpc("record_supplier_qualification", {
    p_supplier: id,
    p_family: String(form.get("family") ?? ""),
    p_decision: String(form.get("decision") ?? ""),
    p_until: String(form.get("until") ?? "") || null,
    p_evidence: String(form.get("evidence") ?? ""),
  });
  const href = `/achats/fournisseurs/${id}`;
  redirect(error ? `${href}?erreur=${encodeURIComponent(error.message)}` : href);
}
