// Portail patient : code d'accès personnel, sessions courtes, lecture côté serveur uniquement.
import { createHash, randomBytes, randomInt } from "node:crypto";
import { cookies, headers } from "next/headers";
import { createServiceClient } from "@/lib/supabase/server";

export const PORTAL_COOKIE = "gs_portail";
export const SESSION_MIN = 30;
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";   // sans 0/O ni 1/I

export function newCode() {
  let s = "";
  for (let i = 0; i < 8; i++) s += ALPHABET[randomInt(ALPHABET.length)];
  return s;
}
export const normCode = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");
export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
export const codeHash = (code: string) => sha256(`portail:${normCode(code)}`);
export const formatCode = (c: string) => `${c.slice(0, 4)}-${c.slice(4)}`;

export async function clientIp() {
  const h = await headers();
  return (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || h.get("x-real-ip") || "inconnue";
}

/** Ouvre une session après vérification ; renvoie le jeton en clair (placé en cookie). */
export async function openSession(patientId: string, clinicId: string) {
  const token = randomBytes(32).toString("hex");
  const db = createServiceClient();
  await db.from("patient_portal_sessions").insert({
    token_hash: sha256(token), patient_id: patientId, clinic_id: clinicId, expires_at: new Date(Date.now() + SESSION_MIN * 60000).toISOString(),
  });
  (await cookies()).set(PORTAL_COOKIE, token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/portail", maxAge: SESSION_MIN * 60 });
}

export type PortalSession = { patient_id: string; clinic_id: string; token_hash: string };

/** Session en cours (prolongée à chaque page), ou null. */
export async function portalSession(): Promise<PortalSession | null> {
  const token = (await cookies()).get(PORTAL_COOKIE)?.value;
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return null;
  const db = createServiceClient();
  const { data } = await db.from("patient_portal_sessions").select("patient_id, clinic_id, token_hash, expires_at, ended_at").eq("token_hash", sha256(token)).maybeSingle();
  if (!data || data.ended_at || new Date(data.expires_at) < new Date()) return null;
  const { data: acc } = await db.from("patient_portal_accounts").select("active").eq("patient_id", data.patient_id).maybeSingle();
  if (!acc?.active) return null;
  await db.from("patient_portal_sessions").update({ expires_at: new Date(Date.now() + SESSION_MIN * 60000).toISOString() }).eq("token_hash", data.token_hash);
  return { patient_id: data.patient_id, clinic_id: data.clinic_id, token_hash: data.token_hash };
}

/** Résultats : valeur, unité, normes et indicateur hors normes, à partir des paramètres de l'examen. */
type Param = { name: string; unit?: string; min?: number; max?: number };
export function resultRows(params: Param[] | null, values: Record<string, string> | undefined) {
  const out: { name: string; value: string; unit: string; range: string; flag: "" | "bas" | "haut" }[] = [];
  const vals = values ?? {};
  const names = params?.length ? params.map((p) => p.name) : Object.keys(vals);
  for (const n of names) {
    const v = vals[n];
    if (v === undefined || v === "") continue;
    const p = params?.find((x) => x.name === n);
    const num = Number(String(v).replace(",", "."));
    const flag = p && Number.isFinite(num) && p.min !== undefined && num < p.min ? "bas" : p && Number.isFinite(num) && p.max !== undefined && num > p.max ? "haut" : "";
    out.push({ name: n, value: String(v), unit: p?.unit ?? "", range: p && p.min !== undefined && p.max !== undefined ? `${p.min} – ${p.max}` : "", flag });
  }
  return out;
}
