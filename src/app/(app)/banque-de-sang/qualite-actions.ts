"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";

const num = (v: FormDataEntryValue | null) => { const s = String(v ?? "").replace(",", ".").trim(); return s === "" ? null : Number(s); };
const go = (path: string, error: { message: string } | null, ok: string): never => {
  if (error) redirect(`${path}${path.includes("?") ? "&" : "?"}erreur=${encodeURIComponent(error.message)}`);
  revalidatePath(path.split("?")[0]); revalidatePath("/banque-de-sang");
  redirect(`${path}${path.includes("?") ? "&" : "?"}ok=${ok}`);
};

/** Résultats de la qualification biologique d'une poche issue d'un don. */
export async function qualifyUnit(unitId: string, f: FormData) {
  await requireRole(["admin", "labo"]);
  const v = (k: string) => str(f.get(k));
  const ab = String(f.get("abo_ok") ?? "");
  const { data, error } = await (await createClient()).rpc("qualify_blood_unit", { p_unit: unitId, p_hiv: v("hiv"), p_hbs: v("hbs"), p_hcv: v("hcv"), p_syphilis: v("syphilis"), p_abo_ok: ab === "" ? null : ab === "1" });
  go(data === "non_conforme" ? "/banque-de-sang/qualification?vue=non_conformes" : "/banque-de-sang/qualification", error, String(data ?? "qualifiee"));
}

export async function addStorageDevice(f: FormData) {
  await requireRole(["admin", "labo"]);
  const { error } = await (await createClient()).from("blood_storage_devices").insert({ name: str(f.get("name")) ?? "", kind: String(f.get("kind") ?? ""), min_c: num(f.get("min_c")), max_c: num(f.get("max_c")), location: str(f.get("location")) });
  go("/banque-de-sang/chaine-du-froid", error && { message: error.message.includes("check") ? "La température minimale doit être inférieure à la maximale." : error.message }, "enceinte");
}

export async function addStorageReading(f: FormData) {
  await requireRole(["admin", "labo"]);
  const t = num(f.get("temp_c"));
  if (t == null) go("/banque-de-sang/chaine-du-froid", { message: "Indiquez la température lue." }, "");
  const { error } = await (await createClient()).from("blood_storage_readings").insert({ device_id: String(f.get("device_id") ?? ""), temp_c: t, action_taken: str(f.get("action_taken")) });
  go("/banque-de-sang/chaine-du-froid", error, "releve");
}
