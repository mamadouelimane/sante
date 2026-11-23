"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";
import { processOutbox } from "@/lib/openhim";

const P = "/parametres/openhim";
const enc = encodeURIComponent;
const err = (m: string): never => redirect(`${P}?erreur=${enc(m)}`);

export async function saveHie(f: FormData) {
  await requireRole(["admin"]);
  const mode = String(f.get("mode") ?? "");
  if (!["desactive", "simulation", "api"].includes(mode)) err("Mode inconnu.");
  const endpoint = str(f.get("endpoint"));
  if (endpoint && !/^https:\/\/[^\s]+$/.test(endpoint)) err("L'adresse d'OpenHIM doit commencer par https://");
  const timeout = Math.round(Number(f.get("timeout_s") ?? 10) * 1000);
  if (!Number.isFinite(timeout) || timeout < 1000 || timeout > 30000) err("Délai d'attente entre 1 et 30 secondes.");
  const supabase = await createClient();
  const { error } = await supabase.from("national_connectors").upsert({ kind: "openhim", mode, endpoint, timeout_ms: timeout }, { onConflict: "clinic_id,kind" });
  if (error) err(error.message);
  revalidatePath(P);
  redirect(`${P}?ok=enregistre`);
}

export async function sendNow() {
  const me = await requireRole(["admin"]);
  const r = await processOutbox(createServiceClient(), me.clinic_id, 100);
  revalidatePath(P);
  redirect(`${P}?ok=envoi&e=${r.envoyes}&s=${r.simules}&x=${r.echecs}`);
}

export async function retry(id: string) {
  await requireRole(["admin"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("hie_retry", { p_id: id });
  if (error) err(error.message);
  revalidatePath(P);
  redirect(`${P}?ok=relance`);
}

export async function backfill() {
  await requireRole(["admin"]);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("hie_backfill");
  if (error) err(error.message);
  revalidatePath(P);
  redirect(`${P}?ok=historique&n=${data ?? 0}`);
}
