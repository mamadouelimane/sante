"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";

const enc = encodeURIComponent;
const back = (week: string, error: { message: string } | null, ok: string) => {
  revalidatePath("/rendez-vous/planning"); revalidatePath("/rendez-vous");
  redirect(`/rendez-vous/planning?semaine=${week}&${error ? `erreur=${enc(error.message)}` : `ok=${ok}`}`);
};

export async function addAbsence(week: string, f: FormData) {
  const staff = await requireRole(["admin", "medecin", "accueil"]);
  const doctor = str(f.get("doctor_id")), from = str(f.get("from")), to = str(f.get("to")) ?? str(f.get("from"));
  if (!doctor || !from || !to) back(week, { message: "Médecin et dates obligatoires" }, "");
  const { error } = await (await createClient()).from("doctor_absences").insert({ clinic_id: staff.clinic_id, doctor_id: doctor, start_date: from, end_date: to, reason: str(f.get("reason")) });
  back(week, error && { message: error.message.includes("check") ? "La date de fin précède la date de début" : error.message }, "absence");
}
export async function removeAbsence(week: string, id: string) {
  await requireRole(["admin", "medecin", "accueil"]);
  const { error } = await (await createClient()).from("doctor_absences").delete().eq("id", id);
  back(week, error, "supprimee");
}
/** Annule le rendez-vous pris sur un jour d'absence et prévient le patient par SMS. */
export async function cancelAndNotify(week: string, appt: string) {
  await requireRole(["admin", "medecin", "infirmier", "accueil"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("appointment_notify", { p_appt: appt, p_kind: "report" });
  if (error?.message.includes("téléphone")) {
    const { error: e2 } = await supabase.from("appointments").update({ status: "annule" }).eq("id", appt).eq("status", "prevu");
    back(week, e2, "annule_sans_sms");
  }
  back(week, error, "reporte");
}
