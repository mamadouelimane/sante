"use server";

import { createClient as createPlain } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/env";
import { requireRole } from "@/lib/session";
import { createClient, createServiceClient } from "@/lib/supabase/server";

export async function updateDossier(stay: string, form: FormData) {
  const staff = await requireRole(["admin", "medecin"]);
  const value = (key: string) => String(form.get(key) ?? "").trim();
  const finish = (error?: string): never => redirect(`/morgue/dossier?${new URLSearchParams({ sejour: stay, ...(error ? { erreur: error } : { ok: "1" }) })}`);
  const db = await createClient();
  if (value("record")) {
    const { error } = await db.rpc("verify_mortuary_register", { p_id: value("record") });
    finish(error?.message);
  }
  if (value("kind") === "rapport") {
    const auth = createPlain(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await auth.auth.signInWithPassword({ email: staff.email ?? "", password: String(form.get("password") ?? "") });
    if (error || data.user?.id !== staff.id) finish("Identité du signataire non confirmée.");
    await auth.auth.signOut({ scope: "local" }).catch(() => {});
    const result = await createServiceClient().rpc("archive_mortuary_report", {
      p_actor: staff.id, p_stay: stay, p_ref: value("reference"), p_content: value("details"),
    });
    finish(result.error?.message);
  }
  const { error } = await db.rpc("record_mortuary_register", {
    p_stay: stay, p_kind: value("kind"), p_ref: value("reference"), p_details: value("details"),
  });
  finish(error?.message);
}
