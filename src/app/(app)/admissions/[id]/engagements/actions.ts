"use server";

import { redirect } from "next/navigation";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export async function saveCommitment(admission: string, form: FormData) {
  const staff = await requireRole(["admin", "medecin", "infirmier"]);
  const db = await createClient();
  const value = (key: string) => String(form.get(key) ?? "").trim();
  const id = value("id");
  const result = id
    ? await db.from("admission_commitments").update({
        completed_at: new Date().toISOString(), completed_by: staff.id, evidence: value("evidence"),
      }).eq("id", id).eq("admission_id", admission).select("id").maybeSingle()
    : await db.from("admission_commitments").insert({
        admission_id: admission, title: value("title"), category: value("category"),
        due_on: value("due"), owner_id: value("owner"),
      }).select("id").single();
  const error = result.error?.message ?? (!result.data ? "Action indisponible ou déjà clôturée." : null);
  redirect(`/admissions/${admission}/engagements?${new URLSearchParams(error ? { erreur: error } : { ok: "1" })}`);
}
