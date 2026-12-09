"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";

const B = "/dialyse/postes";
const back = (error: { message: string } | null, ok: string) => { revalidatePath(B); revalidatePath("/dialyse"); redirect(`${B}?${error ? `erreur=${encodeURIComponent(error.message)}` : `ok=${ok}`}`); };

export async function addMachine(f: FormData) {
  const staff = await requireRole(["admin", "medecin", "infirmier"]);
  const { error } = await (await createClient()).from("dialysis_machines").insert({ clinic_id: staff.clinic_id, code: str(f.get("code")), room: str(f.get("room")), isolation: f.get("isolation") === "on" });
  back(error && { message: error.message.includes("unique") ? "Ce code de générateur existe déjà" : error.message }, "generateur");
}
export async function toggleMachine(id: string, active: boolean) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const { error } = await (await createClient()).from("dialysis_machines").update({ active }).eq("id", id);
  back(error, active ? "remis" : "hors_service");
}
export async function assign(enrollment: string, f: FormData) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const { error } = await (await createClient()).rpc("dialysis_assign_machine", { p_enrollment: enrollment, p_machine: str(f.get("machine_id")) });
  back(error, "place");
}
export async function makeup(session: string, f: FormData) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const { error } = await (await createClient()).rpc("dialysis_makeup", { p_session: session, p_day: str(f.get("day")), p_shift: str(f.get("shift")) });
  back(error, "rattrapage");
}

export async function reassignSession(session: string, form: FormData) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const { error } = await (await createClient()).rpc("dialysis_reassign_unavailable_machine", {
    p_session: session, p_machine: str(form.get("machine")), p_reason: str(form.get("reason")),
  });
  back(error, "reaffectee");
}
