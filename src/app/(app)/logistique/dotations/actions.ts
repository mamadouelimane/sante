"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";

const B = "/logistique/dotations";
const NOTE = "Réapprovisionnement de la dotation du service";
const back = (dept: string, error: { message: string } | null, ok: string) => { revalidatePath(B); redirect(`${B}?service=${dept}&${error ? `erreur=${encodeURIComponent(error.message)}` : `ok=${ok}`}`); };
const num = (v: FormDataEntryValue | null) => Number(String(v ?? "").replace(",", ".").trim());

export async function saveItem(dept: string, f: FormData) {
  const staff = await requireRole(["admin", "achats", "direction"]);
  const par = num(f.get("par_level")), re = num(f.get("reorder_level"));
  if (!(par > 0) || !(re >= 0) || re >= par) back(dept, { message: "Le seuil doit être inférieur à la dotation" }, "");
  const { error } = await (await createClient()).from("ward_cabinet_items").upsert({ clinic_id: staff.clinic_id, department_id: dept, article_id: str(f.get("article_id")), par_level: par, reorder_level: re });
  back(dept, error, "dotation");
}
export async function removeItem(dept: string, article: string) {
  await requireRole(["admin", "achats", "direction"]);
  const { error } = await (await createClient()).from("ward_cabinet_items").delete().eq("department_id", dept).eq("article_id", article);
  back(dept, error, "retire");
}
/** Inventaire de l'armoire : les quantités saisies remplacent les quantités en armoire. */
export async function count(dept: string, f: FormData) {
  const staff = await requireRole(["admin", "achats", "infirmier", "medecin", "direction"]);
  const supabase = await createClient();
  for (const k of [...f.keys()].filter((x) => x.startsWith("q_"))) {
    const v = String(f.get(k) ?? "").trim();
    if (v === "") continue;
    const n = num(v);
    if (!(n >= 0)) back(dept, { message: "Quantité invalide" }, "");
    const { error } = await supabase.from("ward_cabinet_items").update({ quantity: n, counted_at: new Date().toISOString(), counted_by: staff.id }).eq("department_id", dept).eq("article_id", k.slice(2));
    if (error) back(dept, error, "");
  }
  back(dept, null, "inventaire");
}
/** Demande au magasin central pour ramener à la dotation chaque article arrivé au seuil. */
export async function replenish(dept: string) {
  await requireRole(["admin", "achats", "infirmier", "medecin", "direction"]);
  const supabase = await createClient();
  const { data } = await supabase.from("ward_cabinet_items").select("article_id, par_level, reorder_level, quantity").eq("department_id", dept);
  const items = (data ?? []).filter((x) => Number(x.quantity) <= Number(x.reorder_level)).map((x) => ({ article: x.article_id, quantity: Number(x.par_level) - Number(x.quantity) }));
  if (!items.length) back(dept, { message: "Aucun article n'est au seuil de réapprovisionnement" }, "");
  const { error } = await supabase.rpc("submit_requisition", { p_department: dept, p_store: null, p_needed: null, p_urgent: false, p_note: NOTE, p_items: items });
  back(dept, error, "demande");
}
