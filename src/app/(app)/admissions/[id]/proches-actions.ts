"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";

const R = ["admin", "medecin", "infirmier", "accueil"] as const;
const back = (id: string, error: string | null, ok: string) => { revalidatePath(`/admissions/${id}`); redirect(`/admissions/${id}?${error ? `erreur=${encodeURIComponent(error)}` : `ok=${ok}`}#proches`); };

export async function addContact(admission: string, f: FormData) {
  const staff = await requireRole([...R]);
  if (f.get("consent") !== "on") back(admission, "L'accord du patient est obligatoire pour informer un proche.", "");
  const { error } = await (await createClient()).from("admission_contacts").insert({ clinic_id: staff.clinic_id, admission_id: admission, name: str(f.get("name")), relationship: str(f.get("relationship")), phone: str(f.get("phone")), consent: true });
  back(admission, error ? "Nom et téléphone du proche obligatoires." : null, "proche");
}
export async function removeContact(admission: string, id: string) {
  await requireRole([...R]);
  const { error } = await (await createClient()).from("admission_contacts").update({ removed_at: new Date().toISOString() }).eq("id", id);
  back(admission, error?.message ?? null, "proche_retire");
}
