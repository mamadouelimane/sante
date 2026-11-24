import { createHash, randomBytes } from "node:crypto";
import { headers } from "next/headers";
import type { SupabaseClient } from "@supabase/supabase-js";

export const codeHash = (code: string) => createHash("sha256").update(code).digest("hex");

/** Adresse publique de l'application, pour construire les liens à transmettre. */
export async function appOrigin() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "gravity-sante.vercel.app";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

/**
 * Crée un lien d'activation à usage unique (72 h). Les liens précédents encore valides pour la même adresse sont annulés.
 * Ne doit être appelé qu'avec le client « service », après vérification des droits de l'appelant.
 */
export async function createActivation(admin: SupabaseClient, p: { email: string; userId: string | null; kind: "operateur" | "personnel"; clinicId?: string | null; createdBy: string | null }) {
  const code = randomBytes(24).toString("base64url");
  const email = p.email.toLowerCase();
  await admin.from("account_activations").update({ used_at: new Date().toISOString() }).eq("email", email).is("used_at", null);
  const { error } = await admin.from("account_activations").insert({
    code_hash: codeHash(code), email, user_id: p.userId, kind: p.kind, clinic_id: p.clinicId ?? null, created_by: p.createdBy,
    expires_at: new Date(Date.now() + 72 * 3600 * 1000).toISOString(),
  });
  if (error) throw new Error(error.message);
  return `${await appOrigin()}/compte/activation?code=${code}`;
}

export type Activation = { id: string; email: string; user_id: string | null; kind: "operateur" | "personnel"; clinic_id: string | null; expires_at: string; used_at: string | null };

/** Lien valide (non utilisé, non expiré) ? */
export async function findActivation(admin: SupabaseClient, code: string) {
  if (!/^[A-Za-z0-9_-]{20,80}$/.test(code)) return null;
  const { data } = await admin.from("account_activations").select("id, email, user_id, kind, clinic_id, expires_at, used_at").eq("code_hash", codeHash(code)).maybeSingle();
  const a = data as Activation | null;
  if (!a || a.used_at || new Date(a.expires_at) < new Date()) return null;
  return a;
}

/** Cherche un compte d'authentification par adresse (pages de 200, suffisant pour un établissement). */
export async function findAuthUser(admin: SupabaseClient, email: string) {
  const e = email.toLowerCase();
  const { data: prof } = await admin.from("profiles").select("id").ilike("email", e).maybeSingle();
  if (prof?.id) return prof.id as string;
  for (let page = 1; page <= 25; page++) {
    const { data } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    const u = data?.users.find((x) => x.email?.toLowerCase() === e);
    if (u) return u.id;
    if (!data || data.users.length < 200) break;
  }
  return null;
}

/** Mot de passe aléatoire impossible à deviner : rend inutilisable l'ancien mot de passe en attendant l'activation. */
export const unusablePassword = () => `${randomBytes(24).toString("base64url")}9a`;
