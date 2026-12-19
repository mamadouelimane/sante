"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";

const msg = (s: string) => encodeURIComponent(s);
const ROLES = ["admin", "medecin", "infirmier"] as const;

export async function requestTransfer(f: FormData) {
  const staff = await requireRole([...ROLES]);
  const supabase = await createClient();
  const adm = String(f.get("admission_id") ?? "");
  const { data: a } = await supabase.from("admissions").select("patient_id").eq("id", adm).maybeSingle();
  if (!a) redirect(`/lits/transferts-externes?erreur=${msg("Choisissez un patient hospitalisé.")}`);
  const { data, error } = await supabase.from("external_transfers").insert({ clinic_id: staff.clinic_id, admission_id: adm, patient_id: a!.patient_id, facility_id: str(f.get("facility_id")), facility_name: str(f.get("facility_name")), reason: str(f.get("reason")) ?? "", specialty: str(f.get("specialty")), urgency: String(f.get("urgency") ?? "normale") }).select("id").single();
  if (error) redirect(`/lits/transferts-externes?erreur=${msg(error.code === "23505" ? "Un transfert est déjà en cours pour ce patient." : error.message.includes("facility") ? "Choisissez ou saisissez l'établissement d'accueil." : error.message.includes("reason") ? "Le motif est obligatoire." : error.message)}`);
  redirect(`/lits/transferts-externes/${data!.id}`);
}
export async function updateTransfer(id: string, f: FormData) {
  await requireRole([...ROLES]);
  const supabase = await createClient();
  const b = (k: string) => f.get(k) === "on";
  const status = String(f.get("status"));
  if (status === "recu") {
    const { data, error } = await supabase.from("external_transfers").update({ status, received_by: str(f.get("received_by")) })
      .eq("id", id).eq("status", "parti").not("er_visit_id", "is", null).select("id").maybeSingle();
    redirect(`/lits/transferts-externes/${id}?${!error && data ? "ok=1" : `erreur=${msg(error?.message ?? "Réception indisponible.")}`}`);
  }
  if (status === "parti") {
    // le départ clôt l'hospitalisation : la règle du diagnostic CIM-10 obligatoire s'applique avant tout changement
    const { data: x } = await supabase.from("external_transfers").select("admission:admissions(icd_code, clinic:clinics(require_icd))").eq("id", id).single();
    const a = x?.admission as unknown as { icd_code: string | null; clinic: { require_icd: boolean } } | undefined;
    if (a && !a.icd_code && a.clinic?.require_icd) redirect(`/lits/transferts-externes/${id}?erreur=${msg("Saisissez le diagnostic principal CIM-10 dans le dossier d'hospitalisation avant le départ.")}`);
  }
  const { data: t, error } = await supabase.from("external_transfers").update({ status, contacted_name: str(f.get("contacted_name")), refusal_reason: str(f.get("refusal_reason")), transport: str(f.get("transport")), doc_letter: b("doc_letter"), doc_summary: b("doc_summary"), doc_imaging: b("doc_imaging"), doc_consent: b("doc_consent"), belongings_returned: b("belongings_returned") }).eq("id", id).select("admission_id, number, facility_name, facility:partner_facilities(name)").single();
  if (error) redirect(`/lits/transferts-externes/${id}?erreur=${msg(error.message.split("\n")[0])}`);
  if (status === "parti" && t?.admission_id) {
    const dest = (t!.facility as unknown as { name: string } | null)?.name ?? t!.facility_name;
    const { error: e2 } = await supabase.from("admissions").update({ status: "transfere", discharge_summary: str(f.get("discharge_summary")) ?? `Transfert ${t!.number} vers ${dest}.` }).eq("id", t!.admission_id).eq("status", "en_cours");
    if (e2) redirect(`/lits/transferts-externes/${id}?erreur=${msg(e2.message)}`);
    revalidatePath("/lits");
  }
  revalidatePath(`/lits/transferts-externes/${id}`); redirect(`/lits/transferts-externes/${id}?ok=1`);
}
