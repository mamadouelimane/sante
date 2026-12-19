"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";
import { news2 } from "@/lib/news2";

const CLIN = ["admin", "medecin", "infirmier"] as const;
const n = (v: FormDataEntryValue | null) => { const x = parseFloat(String(v ?? "").replace(",", ".")); return Number.isFinite(x) ? x : null; };
const back = (id: string, tab: string, err?: string | null): never => {
  revalidatePath(`/admissions/${id}/soins`);
  redirect(`/admissions/${id}/soins?vue=${tab}${err ? `&erreur=${encodeURIComponent(err)}` : "&ok=1"}`);
};

export async function addVitals(admissionId: string, patientId: string, f: FormData) {
  const staff = await requireRole([...CLIN]);
  const supabase = await createClient();
  const v = {
    sys: n(f.get("sys")), dia: n(f.get("dia")), hr: n(f.get("hr")), rr: n(f.get("rr")), spo2: n(f.get("spo2")),
    o2: f.get("o2") === "1", temp: n(f.get("temp")), consciousness: str(f.get("consciousness")) ?? "A",
    pain: n(f.get("pain")), glucose: n(f.get("glucose")), weight: n(f.get("weight")),
  };
  const hasScoreMeasurements = [v.sys, v.hr, v.rr, v.spo2, v.temp].some((x) => x !== null);
  if (!hasScoreMeasurements && [v.dia, v.pain, v.glucose, v.weight].every((x) => x === null)) {
    back(admissionId, "constantes", "Saisissez au moins une mesure.");
  }
  const score = hasScoreMeasurements ? news2(v).score : null;
  const { error } = await supabase.from("vitals").insert({ ...v, news2: score, notes: str(f.get("notes")), clinic_id: staff.clinic_id, patient_id: patientId, admission_id: admissionId, taken_by: staff.id });
  back(admissionId, "constantes", error?.message);
}

export async function administer(admissionId: string, fileNumber: string, f: FormData) {
  const staff = await requireRole([...CLIN]);
  const supabase = await createClient();
  const scan = String(f.get("scan") ?? "").trim().toUpperCase();
  if (scan && scan !== fileNumber.toUpperCase()) back(admissionId, "administrations", `Bracelet scanné (${scan}) différent du patient (${fileNumber}) : administration bloquée.`);
  const { error } = await supabase.from("med_admins").insert({
    clinic_id: staff.clinic_id, admission_id: admissionId, prescription_item_id: str(f.get("item_id")),
    status: str(f.get("status")) ?? "donne", dose: str(f.get("dose")), scanned: scan === fileNumber.toUpperCase(),
    note: str(f.get("note")), given_by: staff.id,
  });
  back(admissionId, "administrations", error?.message);
}

export async function addNote(admissionId: string, f: FormData) {
  const staff = await requireRole([...CLIN]);
  const supabase = await createClient();
  const target = str(f.get("target"));
  if (!target) back(admissionId, "transmissions", "La cible est obligatoire.");
  const { error } = await supabase.from("nursing_notes").insert({
    clinic_id: staff.clinic_id, admission_id: admissionId, target, data: str(f.get("data")), actions: str(f.get("actions")), results: str(f.get("results")), author_id: staff.id,
  });
  back(admissionId, "transmissions", error?.message);
}
