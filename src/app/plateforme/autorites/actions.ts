"use server";
import { redirect } from "next/navigation";
import { requireOperator } from "@/lib/platform";
import { createClient } from "@/lib/supabase/server";

export async function setGrant(f: FormData) {
  await requireOperator();
  const scope = String(f.get("scope") ?? "") || null;
  const { error } = await (await createClient()).rpc("platform_set_authority_grant", {
    p_clinic: String(f.get("clinic")), p_scope: scope, p_region: String(f.get("region") ?? "") || null, p_district: String(f.get("district") ?? "") || null, p_label: String(f.get("label") ?? "").trim() || "Autorité sanitaire",
  });
  redirect(`/plateforme/autorites?${error ? `erreur=${encodeURIComponent(error.message)}` : "ok=1"}`);
}
