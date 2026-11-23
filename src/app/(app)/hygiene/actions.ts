"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";

const enc = encodeURIComponent;
const go = (error: { message: string } | null, ok: string): never => { revalidatePath("/hygiene"); redirect(`/hygiene?${error ? "erreur=" + enc(error.message) : "ok=" + ok}`); };

export async function addZone(f: FormData) {
  await requireRole(["admin", "qualite", "technique", "infirmier"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("save_hygiene_zone", { p_name: String(f.get("name") ?? ""), p_risk: Number(f.get("risk") || 2), p_per_day: Number(f.get("per_day") || 1) });
  go(error, "zone");
}
export async function logCleaning(zone: string, kind: string, f: FormData) {
  await requireRole(["admin", "qualite", "technique", "infirmier", "medecin"]);
  const c = f.get("compliant");
  const supabase = await createClient();
  const { error } = await supabase.rpc("log_cleaning", { p_zone: zone, p_kind: kind, p_product: str(f.get("product")), p_compliant: c === "1" ? true : c === "0" ? false : null, p_note: str(f.get("note")) });
  go(error, kind);
}
