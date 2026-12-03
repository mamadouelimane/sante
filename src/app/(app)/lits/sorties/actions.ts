"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";
import { WARD_ROLES } from "@/lib/types";

const enc = encodeURIComponent;
const back = (q: string, error: { message: string } | null, ok: string, a: string) => {
  revalidatePath("/lits/sorties"); revalidatePath("/lits");
  redirect(`/lits/sorties?${q}${q ? "&" : ""}${error ? `erreur=${enc(error.message)}` : `ok=${ok}`}#a-${a}`);
};

export async function setExpected(adm: string, q: string, f: FormData) {
  await requireRole(WARD_ROLES);
  const { error } = await (await createClient()).from("admissions").update({ expected_discharge: str(f.get("date")) }).eq("id", adm).eq("status", "en_cours");
  back(q, error, "date", adm);
}
export async function saveChecklist(adm: string, q: string, f: FormData) {
  const staff = await requireRole(WARD_ROLES);
  const { error } = await (await createClient()).from("discharge_plans").upsert({ admission_id: adm, clinic_id: staff.clinic_id, items: f.getAll("item").map(String), updated_by: staff.id, updated_at: new Date().toISOString() });
  back(q, error, "checklist", adm);
}
/** Salon de sortie : le patient attend sa sortie hors de la chambre ; le lit est libéré pour le nettoyage. */
export async function toLounge(adm: string, q: string) {
  const staff = await requireRole(WARD_ROLES);
  const supabase = await createClient();
  const { error } = await supabase.from("admissions").update({ bed_id: null }).eq("id", adm).eq("status", "en_cours");
  if (!error) await supabase.from("discharge_plans").upsert({ admission_id: adm, clinic_id: staff.clinic_id, lounge_at: new Date().toISOString(), updated_by: staff.id, updated_at: new Date().toISOString() }, { onConflict: "admission_id", ignoreDuplicates: false });
  back(q, error, "salon", adm);
}
