"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str, toInt } from "@/lib/format";

const enc = encodeURIComponent;
const n = (v: FormDataEntryValue | null) => { const x = toInt(v); return x === null || Number.isNaN(x) ? null : x; };

export async function receivePacuHandover(surgery: string, form: FormData) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const db = await createClient();
  const { error } = await db.rpc("receive_pacu_handover", { p_surgery: surgery, p_note: str(form.get("note")) });
  revalidatePath("/bloc/temps-reel");
  redirect(error ? `/bloc/sspi?erreur=${enc(error.message)}` : `/bloc/sspi?ok=transmission#s-${surgery}`);
}

export async function addPacuObs(surgery: string, f: FormData) {
  const staff = await requireRole(["admin", "medecin", "infirmier"]);
  const supabase = await createClient();
  const crit = ["activity", "respiration", "circulation", "consciousness", "saturation"].map((k) => n(f.get(k)));
  if (crit.some((x) => x === null)) redirect(`/bloc/sspi?erreur=${enc("Notez les cinq critères d'Aldrete.")}#s-${surgery}`);
  const [activity, respiration, circulation, consciousness, saturation] = crit as number[];
  const temp = str(f.get("temp"));
  const { error } = await supabase.from("pacu_observations").insert({ clinic_id: staff.clinic_id, surgery_id: surgery, activity, respiration, circulation, consciousness, saturation,
    pain: n(f.get("pain")), nausea: n(f.get("nausea")), sys: n(f.get("sys")), dia: n(f.get("dia")), hr: n(f.get("hr")), spo2: n(f.get("spo2")),
    temp: temp ? Number(temp.replace(",", ".")) : null, note: str(f.get("note")) });
  revalidatePath("/bloc/sspi");
  redirect(error ? `/bloc/sspi?erreur=${enc(error.message)}#s-${surgery}` : `/bloc/sspi?ok=surveillance#s-${surgery}`);
}

export async function releasePacuPatient(surgery: string, f: FormData) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("pacu_release", { p_surgery: surgery, p_destination: str(f.get("destination")) ?? "service", p_note: str(f.get("note")) ?? "" });
  revalidatePath("/bloc/sspi"); revalidatePath("/bloc/temps-reel");
  redirect(error ? `/bloc/sspi?erreur=${enc(error.message)}#s-${surgery}` : "/bloc/sspi?ok=sortie");
}
