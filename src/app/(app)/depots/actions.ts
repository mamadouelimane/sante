"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str, toInt } from "@/lib/format";

const msg = (s: string) => encodeURIComponent(s);
const R = ["admin", "accueil", "infirmier", "medecin", "caisse"] as const;

export async function addDeposit(f: FormData) {
  const staff = await requireRole([...R]);
  const supabase = await createClient();
  const file = str(f.get("file_number"));
  const { data: p } = file ? await supabase.from("patients").select("id").eq("file_number", file).maybeSingle() : { data: null };
  if (!p) redirect(`/depots?erreur=${msg("Dossier patient introuvable.")}`);
  const { data: a } = await supabase.from("admissions").select("id").eq("patient_id", p!.id).eq("status", "en_cours").maybeSingle();
  const { data, error } = await supabase.from("patient_valuables").insert({ clinic_id: staff.clinic_id, number: "", patient_id: p!.id, admission_id: a?.id ?? null, kind: f.get("kind") === "objet_trouve" ? "objet_trouve" : "valeurs",
    items: str(f.get("items")) ?? "", cash_amount: Math.max(0, toInt(f.get("cash_amount"))), location: str(f.get("location")), witness: str(f.get("witness")) }).select("id").single();
  if (error) redirect(`/depots?erreur=${msg(error.message.includes("check") ? "Décrivez les objets déposés." : error.message)}`);
  revalidatePath("/depots"); redirect(`/depots/${data!.id}`);
}
export async function returnDeposit(id: string, f: FormData) {
  await requireRole([...R]);
  const supabase = await createClient();
  const { error } = await supabase.from("patient_valuables").update({ returned_at: new Date().toISOString(), returned_to: str(f.get("returned_to")) }).eq("id", id);
  if (error) redirect(`/depots/${id}?erreur=${msg(error.message.includes("check") ? "Indiquez à qui les objets sont rendus." : error.message)}`);
  revalidatePath("/depots"); redirect(`/depots/${id}?ok=1`);
}
