"use server";
import { createHash, randomBytes } from "node:crypto";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";

const P = "/labo/automates";
const KEY_COOKIE = "gs_cle_automate";
const err = (m: string): never => redirect(`${P}?erreur=${encodeURIComponent(m)}`);

export async function addInstrument(f: FormData) {
  await requireRole(["admin", "labo"]);
  const name = String(f.get("name") ?? "").trim(), protocol = String(f.get("protocol") ?? "hl7");
  if (name.length < 2 || !["hl7", "astm"].includes(protocol)) err("Nom et protocole obligatoires.");
  const supabase = await createClient();
  const { error } = await supabase.from("lab_instruments").insert({ name, protocol });
  if (error) err(error.message);
  revalidatePath(P); redirect(`${P}?ok=automate`);
}
export async function toggleInstrument(id: string, active: boolean) {
  await requireRole(["admin", "labo"]);
  const supabase = await createClient();
  await supabase.from("lab_instruments").update({ active }).eq("id", id);
  revalidatePath(P);
}
/** Nouvelle clé : seule l'empreinte est gardée ; la clé est transmise à la page une seule fois par un
 * cookie très court (60 s, httpOnly, limité à cette page), puis effacée à l'affichage suivant. */
export async function newKey(id: string) {
  await requireRole(["admin", "labo"]);
  const key = `lab_${randomBytes(24).toString("base64url")}`;
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_instrument_key", { p_instrument: id, p_hash: createHash("sha256").update(key).digest("hex") });
  if (error) err(error.message);
  (await cookies()).set(KEY_COOKIE, `${id}:${key}`, { httpOnly: true, sameSite: "strict", path: P, maxAge: 60, secure: process.env.NODE_ENV === "production" });
  redirect(`${P}?cle=${id}#${id}`);
}
export async function addMapping(instrumentId: string, f: FormData) {
  await requireRole(["admin", "labo"]);
  const code = String(f.get("code") ?? "").trim();
  const [testId, ...rest] = String(f.get("target") ?? "").split("|");
  const param = rest.join("|");
  if (!code || !testId || !param) err("Code de l'automate et paramètre obligatoires.");
  const supabase = await createClient();
  const { error } = await supabase.from("lab_instrument_mappings").upsert({ instrument_id: instrumentId, code, test_id: testId, param_name: param }, { onConflict: "instrument_id,code" });
  if (error) err(error.message);
  revalidatePath(P); redirect(`${P}?ok=correspondance#${instrumentId}`);
}
export async function deleteMapping(id: string) {
  await requireRole(["admin", "labo"]);
  const supabase = await createClient();
  await supabase.from("lab_instrument_mappings").delete().eq("id", id);
  revalidatePath(P);
}
