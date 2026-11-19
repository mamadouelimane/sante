"use server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";

const W = ["admin", "medecin", "infirmier"] as const;
const num = (v: FormDataEntryValue | null) => { const s = String(v ?? "").trim().replace(",", "."); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; };
const go = (id: string, q: string): never => redirect(`/bloc/${id}/anesthesie?${q}`);
const enc = encodeURIComponent;
const ts = (v: FormDataEntryValue | null) => { const s = str(v); return s ? new Date(s).toISOString() : null; };

export async function saveConsult(id: string, f: FormData) {
  await requireRole(["admin", "medecin"]);
  const supabase = await createClient();
  const asa = num(f.get("asa"));
  if (!asa || asa < 1 || asa > 5) go(id, `erreur=${enc("Classe ASA obligatoire (1 à 5).")}`);
  const row = {
    surgery_id: id, weight: num(f.get("weight")), height: num(f.get("height")), asa, mallampati: num(f.get("mallampati")),
    mouth_opening_ok: f.get("mouth_opening") === "1", neck_mobility_ok: f.get("neck_mobility") === "1", difficult_airway: f.get("difficult_airway") === "1",
    allergies: str(f.get("allergies")), history: str(f.get("history")), current_treatments: str(f.get("current_treatments")),
    fasting_instructions: str(f.get("fasting")), premedication: str(f.get("premedication")), planned_technique: String(f.get("technique") ?? "generale"),
    blood_ordered: Math.max(0, num(f.get("blood_ordered")) ?? 0), consent: f.get("consent") === "1", fit_for_surgery: f.get("fit") !== "0", notes: str(f.get("notes")),
  };
  const { error } = await supabase.from("anesthesia_consults").upsert(row, { onConflict: "surgery_id" });
  if (error) go(id, `erreur=${enc(error.message)}`);
  go(id, "ok=cpa");
}

export async function startRecord(id: string, f: FormData) {
  await requireRole([...W]);
  const supabase = await createClient();
  const { error } = await supabase.from("anesthesia_records").insert({ surgery_id: id, technique: str(f.get("technique")), induction_at: ts(f.get("induction_at")) ?? new Date().toISOString(), intubation: str(f.get("intubation")) });
  if (error) go(id, `erreur=${enc(error.message.includes("unique") ? "La feuille d'anesthésie est déjà ouverte." : error.message)}`);
  go(id, "ok=debut");
}

export async function addEvent(id: string, recordId: string, kind: "constantes" | "medicament" | "evenement", f: FormData) {
  await requireRole([...W]);
  const supabase = await createClient();
  const { error } = await supabase.from("anesthesia_events").insert({ record_id: recordId, kind, at: ts(f.get("at")) ?? new Date().toISOString(),
    sys: num(f.get("sys")), dia: num(f.get("dia")), hr: num(f.get("hr")), spo2: num(f.get("spo2")), etco2: num(f.get("etco2")), temp: num(f.get("temp")),
    drug: str(f.get("drug")), dose: str(f.get("dose")), route: str(f.get("route")), note: str(f.get("note")) });
  if (error) go(id, `erreur=${enc(error.message.includes("check") ? (kind === "medicament" ? "Médicament et dose obligatoires." : "Saisissez au moins une constante.") : error.message)}`);
  go(id, `ok=${kind}`);
}

export async function closeRecord(id: string, recordId: string, f: FormData) {
  await requireRole([...W]);
  const supabase = await createClient();
  const { error } = await supabase.from("anesthesia_records").update({ end_at: ts(f.get("end_at")) ?? new Date().toISOString(), blood_loss_ml: num(f.get("blood_loss")),
    fluids_ml: num(f.get("fluids")), urine_ml: num(f.get("urine")), incidents: str(f.get("incidents")), pacu_in_at: ts(f.get("pacu_in_at")) ?? new Date().toISOString(), aldrete_in: num(f.get("aldrete_in")) }).eq("id", recordId);
  if (error) go(id, `erreur=${enc(error.message)}`);
  go(id, "ok=fin");
}

export async function releasePacu(id: string, recordId: string, f: FormData) {
  await requireRole([...W]);
  const supabase = await createClient();
  const { error } = await supabase.from("anesthesia_records").update({ pacu_out_at: new Date().toISOString(), aldrete_out: num(f.get("aldrete_out")) }).eq("id", recordId);
  if (error) go(id, `erreur=${enc(error.message.includes("check") ? "Sortie de salle de réveil refusée : le score d'Aldrete doit être d'au moins 9/10." : error.message)}`);
  go(id, "ok=sortie");
}
