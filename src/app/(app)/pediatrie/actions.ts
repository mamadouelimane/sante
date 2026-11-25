"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";

const enc = encodeURIComponent;
const M = "/pediatrie/malnutrition";
const num = (v: FormDataEntryValue | null) => { const s = String(v ?? "").trim().replace(",", "."); return s ? Number(s) : null; };

export async function openCase(f: FormData) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const supabase = await createClient();
  const file = str(f.get("file"));
  const { data: pt } = file ? await supabase.from("patients").select("id").eq("file_number", file).maybeSingle() : { data: null };
  if (!pt) redirect(`${M}?erreur=${enc("Dossier introuvable.")}`);
  const { data, error } = await supabase.rpc("mal_open", { p_patient: pt!.id, p_admission: str(f.get("admission_id")), p_weight: num(f.get("weight")), p_muac: num(f.get("muac")),
    p_whz: num(f.get("whz")), p_oedema: str(f.get("oedema")) ?? "0", p_appetite: str(f.get("appetite")) ?? "non_fait", p_complications: str(f.get("complications")) });
  if (error) redirect(`${M}?erreur=${enc(error.message)}`);
  revalidatePath(M); redirect(`${M}/${data}?ok=ouvert`);
}
export async function addVisit(id: string, f: FormData) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const { error } = await (await createClient()).rpc("mal_visit", { p_case: id, p_weight: num(f.get("weight")), p_muac: num(f.get("muac")), p_oedema: str(f.get("oedema")) ?? "0", p_note: str(f.get("note")) });
  if (error) redirect(`${M}/${id}?erreur=${enc(error.message)}`);
  revalidatePath(`${M}/${id}`); redirect(`${M}/${id}?ok=visite`);
}
export async function closeCase(id: string, f: FormData) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const { error } = await (await createClient()).rpc("mal_close", { p_case: id, p_outcome: String(f.get("outcome") ?? ""), p_note: str(f.get("note")) });
  if (error) redirect(`${M}/${id}?erreur=${enc(error.message)}`);
  revalidatePath(M); redirect(`${M}/${id}?ok=clos`);
}
