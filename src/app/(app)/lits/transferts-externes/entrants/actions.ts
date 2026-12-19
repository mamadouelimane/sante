"use server";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export async function confirmIncomingTransfer(id: string, step: "accepte" | "refuse" | "recu", form: FormData) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const { error } = await (await createClient()).rpc("respond_to_er_transfer", {
    p_id: id, p_step: step, p_reason: String(form.get("reason") ?? "").trim() || null,
  });
  redirect(`/lits/transferts-externes/entrants?${error ? `erreur=${encodeURIComponent(error.message)}` : "ok=1"}`);
}
