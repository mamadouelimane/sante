"use server";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/session";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { anchorPending } from "@/lib/ledger";

export async function sealAndAnchor() {
  const me = await requireRole(["admin"]);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("seal_ledger_block", {});
  if (error) redirect(`/securite/registre?erreur=${encodeURIComponent(error.message)}`);
  const r = await anchorPending(createServiceClient(), me.clinic_id, 10);
  const s = data as { scelle: boolean; hauteur?: number; entrees?: number };
  redirect(`/securite/registre?ok=${s.scelle ? `bloc-${s.hauteur}-${s.entrees}` : "rien"}&ancres=${r.ok}&echecs=${r.ko}`);
}

export async function verifyNow() {
  await requireRole(["admin", "direction", "qualite"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("verify_ledger", {});
  redirect(`/securite/registre?${error ? `erreur=${encodeURIComponent(error.message)}` : "verifie=1"}`);
}
