"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { FRONT } from "@/lib/types";

const back = (error: { message: string } | null, ok: string) => {
  revalidatePath("/rendez-vous/non-honores"); revalidatePath("/rendez-vous");
  redirect(`/rendez-vous/non-honores?${error ? `erreur=${encodeURIComponent(error.message)}` : `ok=${ok}`}`);
};
/** Rendez-vous restés « prévus » plus de 2 h après l'heure de fin : le patient n'est pas venu. */
export async function markNoShows() {
  await requireRole(FRONT);
  const { error } = await (await createClient()).from("appointments").update({ status: "absent" }).eq("status", "prevu")
    .lt("end_at", new Date(Date.now() - 2 * 3600_000).toISOString()).gte("start_at", new Date(Date.now() - 30 * 86_400_000).toISOString());
  back(error, "pointes");
}
export async function remind(appt: string) {
  await requireRole(FRONT);
  const { error } = await (await createClient()).rpc("appointment_notify", { p_appt: appt, p_kind: "relance" });
  back(error, "relance");
}
