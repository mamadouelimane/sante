"use server";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export async function sendTransferDocument(id: string, kind: "dossier" | "compte_rendu", form: FormData) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const supabase = await createClient();
  const { error } = kind === "dossier"
    ? await supabase.rpc("send_er_transfer_documents", {
      p_transfer: id, p_letter: String(form.get("letter") ?? ""), p_summary: String(form.get("summary") ?? ""),
    })
    : await supabase.rpc("return_er_transfer_report", { p_transfer: id, p_report: String(form.get("report") ?? "") });
  redirect(`/lits/transferts-externes/${id}/dossier?${error ? `erreur=${encodeURIComponent(error.message)}` : "ok=1"}`);
}
