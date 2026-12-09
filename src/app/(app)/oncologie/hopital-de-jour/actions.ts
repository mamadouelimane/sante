"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";

const B = "/oncologie/hopital-de-jour";
const back = (day: string, error: { message: string } | null, ok: string) => { revalidatePath(B); redirect(`${B}?date=${day}&${error ? `erreur=${encodeURIComponent(error.message)}` : `ok=${ok}`}`); };
const num = (v: FormDataEntryValue | null) => { const s = String(v ?? "").trim().replace(",", "."); return s === "" ? null : Number(s); };

export async function recordProductCheck(day: string, cycle: string, form: FormData) {
  await requireRole(["admin", "pharmacie"]);
  const status = str(form.get("status"));
  const note = str(form.get("note"));
  if (status !== "disponible" && (note?.length ?? 0) < 3) {
    back(day, { message: "Précisez le motif de la disponibilité incertaine ou de la rupture." }, "");
  }
  const { error } = await (await createClient()).from("chemo_product_checks").insert({
    cycle_id: cycle, status, note,
  });
  back(day, error, "produits");
}

export async function dayStep(day: string, cycle: string, step: string, f: FormData) {
  await requireRole(["admin", "medecin", "infirmier", "pharmacie"]);
  const { error } = await (await createClient()).rpc("chemo_day_step", { p_cycle: cycle, p_step: step, p_anc: num(f.get("anc")), p_platelets: num(f.get("platelets")), p_note: str(f.get("note")), p_chair: str(f.get("chair_id")) });
  back(day, error, step);
}
export async function addChair(day: string, f: FormData) {
  const staff = await requireRole(["admin", "medecin", "infirmier"]);
  const { error } = await (await createClient()).from("chemo_chairs").insert({ clinic_id: staff.clinic_id, code: str(f.get("code")) });
  back(day, error && { message: error.message.includes("unique") ? "Ce fauteuil existe déjà" : error.message }, "fauteuil_ajoute");
}
