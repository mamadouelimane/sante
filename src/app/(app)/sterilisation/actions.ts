"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";

const P = "/sterilisation";
const enc = encodeURIComponent;
const go = (vue: string, error: { message: string } | null, ok: string): never => {
  revalidatePath(P);
  redirect(`${P}?vue=${vue}&${error ? "erreur=" + enc(error.message.includes("steril_sets_code_check") ? "Code de boîte : 3 à 20 caractères (lettres, chiffres, tirets)." : error.message) : "ok=" + ok}`);
};
const tri = (v: FormDataEntryValue | null) => (v === "1" ? true : v === "0" ? false : null);

export async function addSet(f: FormData) {
  await requireRole(["admin", "infirmier", "technique", "qualite"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("save_steril_set", { p_code: String(f.get("code") ?? ""), p_name: String(f.get("name") ?? ""), p_service: str(f.get("service")), p_instruments: Number(f.get("instruments") || 1) });
  go("boites", error, "boite");
}

export async function startCycle(f: FormData) {
  await requireRole(["admin", "infirmier", "technique", "qualite"]);
  const codes = String(f.get("codes") ?? "").split(/[\s,;]+/).filter(Boolean);
  const supabase = await createClient();
  const { error } = await supabase.rpc("start_steril_cycle", { p_autoclave: String(f.get("autoclave") ?? ""), p_program: String(f.get("program") ?? ""), p_codes: codes });
  go("cycles", error, "cycle");
}

export async function finishCycle(id: string, f: FormData) {
  await requireRole(["admin", "infirmier", "technique", "qualite"]);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("finish_steril_cycle", { p_cycle: id, p_physical: tri(f.get("physical")), p_chemical: tri(f.get("chemical")), p_bowie: tri(f.get("bowie")), p_bio: tri(f.get("bio")), p_reason: str(f.get("reason")) });
  go("cycles", error, String(data));
}

export async function useSet(f: FormData) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("use_steril_set", { p_code: String(f.get("code") ?? ""), p_surgery: str(f.get("surgery_id")) });
  go("bloc", error, "utilisee");
}
