"use server";

import { redirect } from "next/navigation";
import { portalSession } from "@/lib/portal";
import { createServiceClient } from "@/lib/supabase/server";

export async function acknowledgePlan(publication: string) {
  const session = await portalSession();
  if (!session) redirect("/portail?erreur=session");
  const { error } = await createServiceClient().rpc("portal_ack_discharge_plan", {
    p_token: session.token_hash, p_publication: publication,
  });
  redirect(error ? "/portail/sortie?erreur=1" : "/portail/sortie?ok=1");
}
