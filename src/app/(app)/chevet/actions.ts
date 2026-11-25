"use server";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";
import { news2 } from "@/lib/news2";
import { CARE_KIND, SHIFTS, shiftStart } from "@/lib/bedside";
import { parseGs1 } from "@/lib/gs1";

const CLIN = ["admin", "medecin", "infirmier"] as const;
const enc = encodeURIComponent;
const n = (v: FormDataEntryValue | null) => { const x = parseFloat(String(v ?? "").replace(",", ".")); return Number.isFinite(x) ? x : null; };
const idCookie = (adm: string) => `gs_chevet_${adm.replace(/-/g, "").slice(0, 16)}`;
const back = (adm: string, q: string): never => { revalidatePath(`/chevet/${adm}`); redirect(`/chevet/${adm}?${q}`); };

/** Identité vérifiée au lit (bracelet scanné) : valable 15 minutes pour ce patient, sur cet appareil. */
async function verified(adm: string) {
  return (await cookies()).get(idCookie(adm))?.value === "1";
}

/** Scan d'un bracelet depuis la liste : ouvre le dossier du patient hospitalisé correspondant. */
export async function openByWristband(f: FormData) {
  await requireRole([...CLIN]);
  const code = String(f.get("scan") ?? "").trim().toUpperCase();
  if (!code) redirect("/chevet?erreur=" + enc("Scannez ou saisissez le numéro du bracelet."));
  const supabase = await createClient();
  const { data } = await supabase.from("admissions").select("id, patient:patients!inner(file_number)").eq("status", "en_cours").eq("patient.file_number", code).limit(1);
  const a = data?.[0];
  if (!a) redirect("/chevet?erreur=" + enc(`Aucun patient hospitalisé avec le bracelet ${code}.`));
  (await cookies()).set(idCookie(a.id), "1", { httpOnly: true, sameSite: "strict", path: "/chevet", maxAge: 900, secure: process.env.NODE_ENV === "production" });
  redirect(`/chevet/${a.id}?ok=identite`);
}

/** Vérification d'identité au lit : le bracelet doit correspondre au patient ouvert. */
export async function checkIdentity(adm: string, fileNumber: string, f: FormData) {
  await requireRole([...CLIN]);
  const code = String(f.get("scan") ?? "").trim().toUpperCase();
  if (code !== fileNumber.toUpperCase()) {
    (await cookies()).delete({ name: idCookie(adm), path: "/chevet" });
    back(adm, "erreur=" + enc(code ? `ERREUR D'IDENTITÉ : bracelet ${code} ≠ patient ${fileNumber}. Ne rien administrer.` : "Scannez le bracelet."));
  }
  (await cookies()).set(idCookie(adm), "1", { httpOnly: true, sameSite: "strict", path: "/chevet", maxAge: 900, secure: process.env.NODE_ENV === "production" });
  back(adm, "ok=identite");
}

/** Administration d'un créneau : « donné » exige l'identité vérifiée, sinon une justification. */
export async function giveDose(adm: string, itemId: string, slot: string | null, f: FormData) {
  const staff = await requireRole([...CLIN]);
  let status = String(f.get("status") ?? "donne");
  if (status === "non_donne" && f.get("status_nd")) status = String(f.get("status_nd"));
  if (!["donne", "refuse", "non_donne", "reporte"].includes(status)) back(adm, "erreur=" + enc("Statut inconnu."));
  const scanned = await verified(adm);
  const note = f.getAll("note").map((x) => String(x).trim()).find(Boolean) ?? null;
  if (status === "donne" && !scanned && !note) back(adm, "erreur=" + enc("Identité non vérifiée : scannez le bracelet avant d'administrer (ou justifiez)."));
  if (status !== "donne" && !note) back(adm, "erreur=" + enc("Indiquez le motif."));
  // double scan : la boîte GS1 doit correspondre au médicament prescrit (vérifié aussi en base)
  const box = String(f.get("box") ?? "").trim();
  let boxFields: Record<string, unknown> = {};
  if (status === "donne" && box) {
    const g = parseGs1(box);
    if (g.errors.length) back(adm, "erreur=" + enc(`Code de la boîte illisible : ${g.errors.join(", ")}.`));
    boxFields = { box_scanned: true, box_gtin: g.gtin, box_lot: g.lot, box_expiry: g.expiry };
  }
  const supabase = await createClient();
  if (slot) {
    const { count } = await supabase.from("med_admins").select("id", { count: "exact", head: true }).eq("prescription_item_id", itemId).eq("slot_at", slot);
    if (count) back(adm, "erreur=" + enc("Ce créneau est déjà tracé."));
  }
  const { error } = await supabase.from("med_admins").insert({
    clinic_id: staff.clinic_id, admission_id: adm, prescription_item_id: itemId, status, dose: str(f.get("dose")), scanned, note, given_by: staff.id, slot_at: slot, ...boxFields,
  });
  if (error) back(adm, "erreur=" + enc(error.message));
  back(adm, "ok=dose");
}

export async function quickVitals(adm: string, patientId: string, f: FormData) {
  const staff = await requireRole([...CLIN]);
  const v = { sys: n(f.get("sys")), dia: n(f.get("dia")), hr: n(f.get("hr")), rr: n(f.get("rr")), spo2: n(f.get("spo2")), o2: f.get("o2") === "1", temp: n(f.get("temp")), consciousness: str(f.get("consciousness")) ?? "A", pain: n(f.get("pain")), glucose: n(f.get("glucose")),
    pews_behaviour: n(f.get("pews_behaviour")), pews_cardio: n(f.get("pews_cardio")), pews_resp: n(f.get("pews_resp")), pews_extra: n(f.get("pews_extra")) };
  if ([v.sys, v.hr, v.rr, v.spo2, v.temp, v.pews_behaviour].every((x) => x === null)) back(adm, "erreur=" + enc("Saisissez au moins une constante."));
  const s = news2(v);
  const supabase = await createClient();
  const { error } = await supabase.from("vitals").insert({ ...v, news2: s.score, clinic_id: staff.clinic_id, patient_id: patientId, admission_id: adm, taken_by: staff.id });
  if (error) back(adm, "erreur=" + enc(error.message));
  back(adm, `ok=constantes&news2=${s.score}&risque=${s.risk}`);
}

export async function quickNote(adm: string, f: FormData) {
  const staff = await requireRole([...CLIN]);
  const target = str(f.get("target"));
  if (!target) back(adm, "erreur=" + enc("La cible est obligatoire."));
  const supabase = await createClient();
  const { error } = await supabase.from("nursing_notes").insert({ clinic_id: staff.clinic_id, admission_id: adm, target, data: str(f.get("data")), actions: str(f.get("actions")), results: str(f.get("results")), author_id: staff.id });
  if (error) back(adm, "erreur=" + enc(error.message));
  back(adm, "ok=transmission");
}

export async function planTask(adm: string, f: FormData) {
  await requireRole([...CLIN]);
  const kind = String(f.get("kind") ?? "");
  if (!CARE_KIND[kind]) back(adm, "erreur=" + enc("Type de soin inconnu."));
  const times = String(f.get("times") ?? "").split(/[\s,;]+/).filter(Boolean).map((t) => (/^\d{1,2}$/.test(t) ? `${t.padStart(2, "0")}:00` : t.replace(/h$/i, ":00").replace(/^(\d)(?=:)/, "0$1").replace("h", ":")));
  const supabase = await createClient();
  const { error } = await supabase.rpc("plan_care_task", { p_admission: adm, p_kind: kind, p_label: str(f.get("label")) ?? CARE_KIND[kind], p_times: times, p_end: str(f.get("end_on")) });
  if (error) back(adm, "erreur=" + enc(error.message));
  back(adm, "ok=soin_planifie");
}

export async function logTask(adm: string, taskId: string, slot: string, f: FormData) {
  await requireRole([...CLIN]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("log_care_task", { p_task: taskId, p_slot: slot, p_status: String(f.get("status") ?? "fait"), p_value: str(f.get("value")), p_note: str(f.get("note")) });
  if (error) back(adm, "erreur=" + enc(error.message));
  back(adm, "ok=soin");
}

export async function stopTask(adm: string, taskId: string) {
  await requireRole([...CLIN]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("stop_care_task", { p_task: taskId });
  if (error) back(adm, "erreur=" + enc(error.message));
  back(adm, "ok=soin_arrete");
}

export async function handOver(f: FormData) {
  await requireRole([...CLIN]);
  const ward = String(f.get("ward_id") ?? ""), shift = String(f.get("shift") ?? "");
  if (!ward || !SHIFTS[shift]) redirect("/chevet/releve?erreur=" + enc("Choisissez l'unité et le poste."));
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("hand_over", { p_ward: ward, p_shift: shift, p_since: shiftStart(shift).toISOString(), p_notes: str(f.get("notes")) });
  if (error) redirect("/chevet/releve?erreur=" + enc(error.message));
  redirect(`/chevet/releve?unite=${ward}&ok=transmise&id=${data}`);
}

export async function receiveHandover(id: string, ward: string) {
  await requireRole([...CLIN]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("receive_handover", { p_id: id });
  redirect(`/chevet/releve?unite=${ward}&${error ? "erreur=" + enc(error.message) : "ok=prise"}`);
}
