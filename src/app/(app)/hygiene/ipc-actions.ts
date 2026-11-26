"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";

const enc = encodeURIComponent;
const P = "/hygiene/precautions", I = "/hygiene/infections";
async function patientByFile(file: string | null, back: string) {
  const supabase = await createClient();
  const { data } = file ? await supabase.from("patients").select("id").eq("file_number", file.toUpperCase()).maybeSingle() : { data: null };
  if (!data) redirect(`${back}?erreur=${enc("Numéro de dossier introuvable.")}`);
  return { supabase, pid: data!.id as string };
}
export async function openPrecaution(f: FormData) {
  await requireRole(["admin", "medecin", "infirmier", "qualite"]);
  const { supabase, pid } = await patientByFile(str(f.get("file")), P);
  const { error } = await supabase.rpc("precaution_manual", { p_patient: pid, p_organism: str(f.get("organism")) ?? "", p_mdro: str(f.get("mdro")) ?? "", p_kind: String(f.get("kind") ?? "contact") });
  if (error) redirect(`${P}?erreur=${enc(error.message)}`);
  revalidatePath(P); redirect(`${P}?ok=1`);
}
export async function endPrecaution(id: string, f: FormData) {
  await requireRole(["admin", "medecin", "qualite"]);
  const { error } = await (await createClient()).rpc("precaution_end", { p_id: id, p_reason: str(f.get("reason")) ?? "" });
  if (error) redirect(`${P}?erreur=${enc(error.message)}`);
  revalidatePath(P); redirect(`${P}?ok=2`);
}
export async function declareHai(f: FormData) {
  await requireRole(["admin", "medecin", "qualite"]);
  const { error } = await (await createClient()).rpc("hai_declare", { p_admission: String(f.get("admission_id") ?? ""), p_kind: String(f.get("kind") ?? ""), p_onset: str(f.get("onset")),
    p_organism: str(f.get("organism")), p_device: str(f.get("device_id")), p_criteria: str(f.get("criteria")) ?? "" });
  const sej = enc(String(f.get("admission_id") ?? ""));
  if (error) redirect(`${I}?sejour=${sej}&erreur=${enc(error.message)}`);
  revalidatePath(I); redirect(`${I}?ok=1`);
}
export async function recallCycle(id: string, f: FormData) {
  await requireRole(["admin", "technique", "infirmier"]);
  const { data, error } = await (await createClient()).rpc("steril_recall", { p_cycle: id, p_reason: str(f.get("reason")) ?? "" });
  if (error) redirect(`/sterilisation/rappel/${id}?erreur=${enc(error.message)}`);
  revalidatePath("/sterilisation"); redirect(`/sterilisation/rappel/${id}?ok=${data}`);
}
export async function morgueCheck(id: string, f: FormData) {
  await requireRole(["admin", "medecin", "infirmier", "accueil"]);
  const { error } = await (await createClient()).rpc("morgue_check", { p_stay: id, p_infectious: str(f.get("infectious")), p_checker: str(f.get("checker")) });
  if (error) redirect(`/morgue?erreur=${enc(error.message)}`);
  revalidatePath("/morgue"); redirect("/morgue?ok=identite");
}
