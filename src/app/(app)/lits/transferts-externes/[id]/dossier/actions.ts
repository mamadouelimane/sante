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

export async function addTransferAttachment(id: string, form: FormData) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const file = form.get("attachment");
  const path = `/lits/transferts-externes/${id}/dossier`;
  if (!(file instanceof File) || file.size === 0 || file.size > 2 * 1024 * 1024) {
    redirect(`${path}?erreur=${encodeURIComponent("Choisissez un fichier PDF de 2 Mio maximum.")}`);
  }
  const { error } = await (await createClient()).rpc("add_er_transfer_attachment", {
    p_transfer: id, p_filename: file.name, p_content: Buffer.from(await file.arrayBuffer()).toString("base64"),
  });
  redirect(`${path}?${error ? `erreur=${encodeURIComponent(error.message)}` : "ok=piece"}`);
}

export async function acknowledgeTransferReport(id: string) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const { error } = await (await createClient()).rpc("acknowledge_er_transfer_report", { p_transfer: id });
  redirect(`/lits/transferts-externes/${id}/dossier?${error ? `erreur=${encodeURIComponent(error.message)}` : "ok=lecture"}`);
}
