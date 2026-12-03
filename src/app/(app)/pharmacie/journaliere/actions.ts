"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";

const enc = encodeURIComponent;
const friendly = (m: string) => m;

/** Délivre la journée d'une unité : toutes les lignes en une transaction (une erreur annule tout). */
export async function deliverDay(f: FormData) {
  await requireRole(["admin", "pharmacie"]);
  const ward = String(f.get("ward_id")), day = String(f.get("day"));
  const back = `/pharmacie/journaliere?unite=${ward}&jour=${day}`;
  const lines = [...f.entries()].filter(([k]) => k.startsWith("qty_")).map(([k, v]) => ({ item: k.slice(4), qty: Math.max(0, Math.floor(Number(v) || 0)) })).filter((l) => l.qty > 0);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("dispense_day", { p_ward: ward, p_day: day, p_lines: lines });
  if (error) redirect(`${back}&erreur=${enc(friendly(error.message))}`);
  revalidatePath("/pharmacie");
  redirect(`${back}&ok=${data}`);
}

/** Retour d'un médicament délivré mais non administré : remis en stock dans son lot d'origine. */
export async function returnItem(f: FormData) {
  await requireRole(["admin", "pharmacie"]);
  const back = `/pharmacie/journaliere?unite=${f.get("ward_id")}&jour=${f.get("day")}`;
  const supabase = await createClient();
  const { error } = await supabase.rpc("return_item", { p_item: String(f.get("item_id")), p_qty: Number(f.get("qty")), p_reason: String(f.get("reason") ?? "") });
  if (error) redirect(`${back}&erreur=${enc(friendly(error.message))}#retours`);
  revalidatePath("/pharmacie");
  redirect(`${back}&retour=1#retours`);
}
