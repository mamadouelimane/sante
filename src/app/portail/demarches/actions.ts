"use server";

import { randomBytes } from "node:crypto";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { portalSession, sha256 } from "@/lib/portal";
import { createServiceClient } from "@/lib/supabase/server";

const path = "/portail/demarches";

export async function submitComplaint(form: FormData) {
  const s = await portalSession();
  if (!s) redirect("/portail?erreur=session");
  const { data, error } = await createServiceClient().rpc("portal_submit_complaint", {
    p_token: s.token_hash,
    p_department: String(form.get("department") ?? "") || null,
    p_category: String(form.get("category") ?? ""),
    p_description: String(form.get("description") ?? "").trim().slice(0, 4000),
  });
  redirect(path + (error ? "?erreur=reclamation" : `?reference=${Number(data)}`) + "#reclamations");
}

export async function createDelegation(_previous: { code?: string; error?: boolean }, form: FormData): Promise<{ code?: string; error?: boolean }> {
  const s = await portalSession();
  if (!s) redirect("/portail?erreur=session");
  const code = randomBytes(16).toString("hex").toUpperCase();
  const { error } = await createServiceClient().rpc("portal_create_appointment_delegation", {
    p_token: s.token_hash, p_appointment: String(form.get("appointment") ?? ""),
    p_label: String(form.get("label") ?? "").trim().slice(0, 80), p_code_hash: sha256(code),
  });
  if (error) return { error: true };
  revalidatePath(path);
  return { code };
}

export async function revokeDelegation(id: string) {
  const s = await portalSession();
  if (!s) redirect("/portail?erreur=session");
  const { error } = await createServiceClient().rpc("portal_revoke_appointment_delegation", {
    p_token: s.token_hash, p_id: id,
  });
  redirect(path + (error ? "?erreur=delegation" : "?revoque=1") + "#accompagnants");
}
