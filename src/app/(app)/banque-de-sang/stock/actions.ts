"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { GROUPS, PRODUCT } from "@/lib/blood";

const B = "/banque-de-sang/stock";
const back = (error: { message: string } | null, ok: string) => { revalidatePath(B); revalidatePath("/banque-de-sang"); redirect(`${B}?${error ? `erreur=${encodeURIComponent(error.message)}` : `ok=${ok}`}`); };

/** Seuils minimaux : une case vide supprime le seuil (pas d'alerte pour ce produit et ce groupe). */
export async function saveThresholds(f: FormData) {
  const staff = await requireRole(["admin", "labo"]);
  const supabase = await createClient();
  const up: { clinic_id: string; product: string; blood_group: string; min_units: number }[] = [], del: [string, string][] = [];
  for (const p of Object.keys(PRODUCT)) for (const g of GROUPS) {
    const v = String(f.get(`s_${p}_${g}`) ?? "").trim();
    if (v === "") del.push([p, g]);
    else if (/^\d{1,3}$/.test(v)) up.push({ clinic_id: staff.clinic_id, product: p, blood_group: g, min_units: Number(v) });
    else back({ message: `Seuil invalide pour ${PRODUCT[p]} ${g}` }, "");
  }
  if (up.length) { const { error } = await supabase.from("blood_stock_thresholds").upsert(up); if (error) back(error, ""); }
  for (const [p, g] of del) await supabase.from("blood_stock_thresholds").delete().eq("product", p).eq("blood_group", g);
  back(null, "seuils");
}
export async function expireAll() {
  await requireRole(["admin", "labo"]);
  const { error } = await (await createClient()).rpc("expire_blood_units");
  back(error, "perimees");
}
