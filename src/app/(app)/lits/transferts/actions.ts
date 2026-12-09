"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";

const enc = encodeURIComponent;
const CARE = ["admin", "medecin", "infirmier"] as const;
const back = (error: { message: string; code?: string } | null, ok: string) => {
  revalidatePath("/lits/transferts"); revalidatePath("/lits");
  redirect(`/lits/transferts?${error ? `erreur=${enc(error.code === "23505" ? "Une demande de transfert est déjà en cours pour ce patient." : error.message)}` : `ok=${ok}`}`);
};
export async function requestTransfer(f: FormData) {
  const staff = await requireRole([...CARE]);
  const { error } = await (await createClient()).from("ward_transfers").insert({ clinic_id: staff.clinic_id, admission_id: str(f.get("admission_id")), to_ward_id: str(f.get("to_ward_id")),
    reason: str(f.get("reason")) ?? "", handover: str(f.get("handover")) });
  back(error, "demande");
}
export async function requestIcuTransfer(admission: string, form: FormData) {
  await requireRole([...CARE]);
  const { error } = await (await createClient()).rpc("request_icu_transfer", {
    p_admission: admission, p_destination: str(form.get("to_ward_id")), p_reason: str(form.get("reason")),
    p_monitoring: str(form.get("monitoring")), p_pending: str(form.get("pending")),
  });
  if (error) redirect(`/lits/transferts?${new URLSearchParams({ rea: admission, erreur: error.code === "23505"
    ? "Une demande de transfert est déjà en cours." : error.message })}`);
  back(null, "demande");
}
export async function answerTransfer(id: string, accept: boolean, f: FormData) {
  await requireRole([...CARE]);
  const { error } = await (await createClient()).rpc("ward_transfer_answer", { p_id: id, p_accept: accept, p_bed: str(f.get("bed_id")), p_reason: str(f.get("reason")) ?? "" });
  back(error, accept ? "acceptee" : "refusee");
}
export async function closeTransfer(id: string, done: boolean) {
  await requireRole([...CARE]);
  const { error } = await (await createClient()).rpc("ward_transfer_close", { p_id: id, p_done: done });
  back(error, done ? "effectuee" : "annulee");
}
