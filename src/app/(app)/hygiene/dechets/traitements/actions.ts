"use server";

import { redirect } from "next/navigation";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export async function saveTreatment(form: FormData) {
  await requireRole(["admin", "qualite"]);
  const db = await createClient();
  const value = (key: string) => String(form.get(key) ?? "").trim();
  const result = value("operation") === "equipment"
    ? await db.rpc("register_waste_incinerator", {
        p_code: value("code"), p_location: value("location"), p_authorization: value("authorization"), p_until: value("date"),
      })
    : value("operation") === "internal"
      ? await db.rpc("register_internal_waste_treatment", {
          p_incinerator: value("incinerator"), p_lots: form.getAll("lot").map(String),
          p_manifest: value("manifest"), p_evidence: value("evidence"), p_date: value("date"),
        })
      : await db.rpc("verify_waste_treatment", {
          p_removal: value("removal"), p_incinerator: null, p_reference: value("evidence"), p_date: value("date"),
        });
  redirect(`/hygiene/dechets/traitements?${new URLSearchParams(result.error ? { erreur: result.error.message } : { ok: "1" })}`);
}
