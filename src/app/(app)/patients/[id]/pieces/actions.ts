"use server";
import { createHash } from "node:crypto";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";
import { ATTACH_CATEGORY, ATTACH_MAX, ATTACH_MIME } from "@/lib/attachments";

const R = ["admin", "medecin", "infirmier", "accueil", "labo", "imagerie"] as const;
const go = (pid: string, q: string): never => redirect(`/patients/${pid}/pieces?${q}`);

/** Dépôt d'un ou plusieurs fichiers (PDF, JPEG, PNG, WebP ; 5 Mo au plus chacun). */
export async function uploadAttachments(patientId: string, f: FormData) {
  await requireRole([...R]);
  const supabase = await createClient();
  const category = String(f.get("category") ?? "autre");
  if (!ATTACH_CATEGORY[category]) go(patientId, "erreur=Catégorie inconnue.");
  const files = f.getAll("files").filter((x): x is File => x instanceof File && x.size > 0);
  if (!files.length) go(patientId, "erreur=Choisissez au moins un fichier.");
  const title = str(f.get("title"));
  let n = 0;
  for (const file of files) {
    if (!ATTACH_MIME.includes(file.type)) go(patientId, `erreur=${encodeURIComponent(`${file.name} : seuls les PDF et les images (JPEG, PNG, WebP) sont acceptés.`)}`);
    if (file.size > ATTACH_MAX) go(patientId, `erreur=${encodeURIComponent(`${file.name} dépasse 5 Mo : réduisez la résolution du scan.`)}`);
    const buf = Buffer.from(await file.arrayBuffer());
    const { error } = await supabase.from("patient_attachments").insert({
      patient_id: patientId, category, title: (files.length > 1 && title ? `${title} (${n + 1}/${files.length})` : title) ?? file.name.replace(/\.[a-z0-9]+$/i, ""),
      document_date: str(f.get("document_date")), file_name: file.name.slice(0, 200), mime: file.type, size: file.size,
      sha256: createHash("sha256").update(buf).digest("hex"), content: `\\x${buf.toString("hex")}`,
    });
    if (error) go(patientId, `erreur=${encodeURIComponent(error.message)}`);
    n++;
  }
  go(patientId, `ok=${n}`);
}

export async function removeAttachment(patientId: string, id: string) {
  await requireRole([...R]);
  const supabase = await createClient();
  const { error, count } = await supabase.from("patient_attachments").update({ deleted_at: new Date().toISOString() }, { count: "exact" }).eq("id", id).is("deleted_at", null);
  if (error || !count) go(patientId, "erreur=Seul l'auteur du dépôt ou l'administrateur peut retirer une pièce.");
  go(patientId, "ok=retire");
}
