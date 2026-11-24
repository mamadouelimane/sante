"use server";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { getStaff } from "@/lib/session";
import { thumbprint, verifyEsig } from "@/lib/esig-verify";

export async function registerKey(publicJwk: JsonWebKey, fingerprint: string, encrypted: object) {
  await getStaff();
  if (thumbprint(publicJwk) !== fingerprint) return { error: "Empreinte incohérente" };
  const { error } = await (await createClient()).rpc("register_signing_key", { p_public: publicJwk, p_fingerprint: fingerprint, p_encrypted: encrypted });
  return error ? { error: error.message } : { ok: true };
}
export async function revokeMyKey(reason: string) {
  const staff = await getStaff();
  const { error } = await (await createClient()).rpc("revoke_signing_key", { p_user: staff.id, p_reason: reason });
  return error ? { error: error.message } : { ok: true };
}
/** Ce que le navigateur doit signer pour un compte rendu, avec la clé chiffrée du praticien. */
export async function esigPrepare(reportId: string) {
  const staff = await getStaff();
  const supabase = await createClient();
  const [{ data: payload }, { data: key }, { data: r }] = await Promise.all([
    supabase.rpc("report_esig_payload", { p_report: reportId }), supabase.rpc("my_signing_key"),
    supabase.from("clinical_reports").select("signed_by, esig_signature").eq("id", reportId).maybeSingle(),
  ]);
  if (!r || r.signed_by !== staff.id) return { error: "Seul le signataire du compte rendu peut y apposer sa signature électronique." };
  if (r.esig_signature) return { error: "Compte rendu déjà signé électroniquement." };
  if (!payload) return { error: "Compte rendu non signé." };
  if (!key) return { error: "Vous n'avez pas encore de clé de signature (Mon espace → Signature électronique)." };
  return { payload: payload as string, key: key as { id: string; encrypted_private: never; fingerprint: string } };
}
export async function esigSubmit(reportId: string, keyId: string, signature: string) {
  await getStaff();
  const supabase = await createClient();
  const [{ data: payload }, { data: key }] = await Promise.all([supabase.rpc("report_esig_payload", { p_report: reportId }), supabase.rpc("my_signing_key")]);
  const k = key as { id: string; public_jwk: JsonWebKey } | null;
  if (!payload || !k || k.id !== keyId) return { error: "Clé ou compte rendu invalide" };
  if (!(await verifyEsig(k.public_jwk, payload as string, signature))) return { error: "Signature invalide" };
  const { error } = await createServiceClient().rpc("attach_report_esignature", { p_report: reportId, p_key: keyId, p_signature: signature });
  return error ? { error: error.message } : { ok: true };
}
