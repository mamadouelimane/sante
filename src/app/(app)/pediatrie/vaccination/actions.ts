"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str, todayISO } from "@/lib/format";
import { VACCINES } from "@/lib/vaccines";

const B = "/pediatrie/vaccination";
const back = (error: { message: string } | null, ok: string, extra = "") => { revalidatePath(B); redirect(`${B}?${error ? `erreur=${encodeURIComponent(error.message)}` : `ok=${ok}${extra}`}`); };

export async function remind(patient: string, doses: string) {
  await requireRole(["admin", "medecin", "infirmier", "accueil"]);
  const { error } = await (await createClient()).rpc("vaccine_remind", { p_patient: patient, p_doses: doses });
  back(error, "relance");
}
/** Relance groupée : chaque enfant en retard, avec téléphone, pas encore relancé aujourd'hui. */
export async function remindAll(list: { id: string; doses: string }[]) {
  await requireRole(["admin", "medecin", "infirmier", "accueil"]);
  const supabase = await createClient();
  let n = 0;
  for (const x of list.slice(0, 300)) { const { error } = await supabase.rpc("vaccine_remind", { p_patient: x.id, p_doses: x.doses }); if (!error) n++; }
  back(null, "relances", `&n=${n}`);
}
/** Rattrapage en consultation : les doses cochées sont enregistrées comme données aujourd'hui. */
export async function catchUp(patient: string, f: FormData) {
  const staff = await requireRole(["admin", "medecin", "infirmier"]);
  const keys = f.getAll("dose").map(String).filter((k) => VACCINES[k.split(":")[0]]);
  if (!keys.length) back({ message: "Cochez les doses administrées" }, "");
  const { error } = await (await createClient()).from("vaccinations").insert(keys.map((k) => ({ clinic_id: staff.clinic_id, patient_id: patient, vaccine: k.split(":")[0], dose: Number(k.split(":")[1]),
    given_on: todayISO(), lot_number: str(f.get("lot_number")), strategy: "fixe", notes: "Rattrapage" })));
  back(error && { message: error.code === "23505" ? "Une de ces doses est déjà enregistrée" : error.message }, "rattrape", `&n=${keys.length}`);
}
