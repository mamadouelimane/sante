"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";

const ROLES = ["admin", "accueil", "medecin", "infirmier"] as const;
const enc = encodeURIComponent;

export async function addGuardian(child: string, f: FormData) {
  await requireRole([...ROLES]);
  const supabase = await createClient();
  let gp: string | null = null;
  const file = str(f.get("file"));
  if (file) {
    const { data } = await supabase.from("patients").select("id").eq("file_number", file.toUpperCase()).maybeSingle();
    if (!data) redirect(`/patients/${child}?erreur=${enc(`Aucun dossier ${file} : laissez le numéro vide et saisissez le nom et le téléphone.`)}#famille`);
    gp = data!.id;
  }
  if (!gp && !str(f.get("name"))) redirect(`/patients/${child}?erreur=${enc("Indiquez le numéro de dossier du responsable, ou son nom et son téléphone.")}#famille`);
  const { error } = await supabase.rpc("save_guardian", {
    p_child: child, p_guardian_patient: gp, p_name: str(f.get("name")), p_relation: str(f.get("relation")) ?? "autre", p_phone: str(f.get("phone")),
    p_nin: str(f.get("nin")), p_legal: f.get("legal") === "1", p_priority: Number(f.get("priority")) || 1, p_notes: str(f.get("notes")),
  });
  if (error) redirect(`/patients/${child}?erreur=${enc(error.message.includes("nin") ? "Le NIN comporte 13 ou 14 chiffres." : error.message)}#famille`);
  revalidatePath(`/patients/${child}`);
  redirect(`/patients/${child}?ok=responsable#famille`);
}

export async function removeGuardian(child: string, id: string) {
  await requireRole([...ROLES]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("remove_guardian", { p_id: id });
  revalidatePath(`/patients/${child}`);
  redirect(`/patients/${child}?${error ? `erreur=${enc(error.message)}` : "ok=responsable_retire"}#famille`);
}
