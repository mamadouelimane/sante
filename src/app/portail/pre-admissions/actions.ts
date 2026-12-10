"use server";

import { redirect } from "next/navigation";
import { createHash } from "node:crypto";
import { portalSession } from "@/lib/portal";
import { createServiceClient } from "@/lib/supabase/server";

export async function submitPreparation(id: string, form: FormData) {
  const session = await portalSession();
  if (!session) redirect("/portail?erreur=session");
  const { error } = await createServiceClient().rpc("submit_preadmission_portal", {
    p_id: id, p_patient: session.patient_id, p_clinic: session.clinic_id,
    p_identity: form.get("identity") === "on", p_coverage: form.get("coverage") === "on",
  });
  redirect(error ? "/portail/pre-admissions?erreur=1" : "/portail/pre-admissions?ok=1");
}

export async function uploadPreparationDocument(id: string, form: FormData) {
  const session = await portalSession();
  if (!session) redirect("/portail?erreur=session");
  const kind = form.get("kind");
  const file = form.get("file");
  if ((kind !== "identity" && kind !== "coverage") || !(file instanceof File) || file.size === 0 || file.size > 2 * 1024 * 1024) {
    redirect("/portail/pre-admissions?erreur=fichier");
  }
  const bytes = Buffer.from(await file.arrayBuffer());
  const header = bytes.subarray(0, 8).toString("hex");
  const valid = (file.type === "application/pdf" && header.startsWith("255044462d"))
    || (file.type === "image/jpeg" && header.startsWith("ffd8ff"))
    || (file.type === "image/png" && header === "89504e470d0a1a0a");
  if (!valid) redirect("/portail/pre-admissions?erreur=fichier");
  const { error } = await createServiceClient().rpc("deposit_preadmission_document", {
    p_id: id, p_patient: session.patient_id, p_clinic: session.clinic_id, p_kind: kind,
    p_file_name: file.name.slice(0, 200), p_mime: file.type,
    p_sha256: createHash("sha256").update(bytes).digest("hex"), p_content: `\\x${bytes.toString("hex")}`,
  });
  redirect(error ? "/portail/pre-admissions?erreur=depot" : "/portail/pre-admissions?ok=depot");
}
