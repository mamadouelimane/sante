// Passerelle USSD (format des agrégateurs : sessionId, serviceCode, phoneNumber, text « 1*2*3 »).
// Réponse en texte : « CON … » (le menu continue) ou « END … » (fin de session).
// Le patient est identifié par le numéro transmis par l'opérateur ; aucune donnée médicale n'est affichée.
import { createServiceClient } from "@/lib/supabase/server";

type Db = ReturnType<typeof createServiceClient>;
const DAYS = ["dim.", "lun.", "mar.", "mer.", "jeu.", "ven.", "sam."];
const hhmm = (d: Date) => d.toISOString().slice(11, 16);
const dayLabel = (d: Date) => `${DAYS[d.getUTCDay()]} ${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
const ymd = (d: Date) => d.toISOString().slice(0, 10);

/** 9 derniers chiffres d'un numéro sénégalais (+221 77 123 45 67 → 771234567). */
export const phoneKey = (s: string) => s.replace(/\D/g, "").slice(-9);

type Slot = { doctor_id: string; start_at: string; slot_min: number };

export async function handleUssd(db: Db, clinicId: string, phone: string, text: string): Promise<string> {
  const key = phoneKey(phone);
  if (key.length !== 9) return "END Numéro non reconnu.";
  const { data: clinic } = await db.from("clinics").select("name, address, phone").eq("id", clinicId).single();
  const { data: pats } = await db.from("patients").select("id, first_name, last_name, phone").eq("clinic_id", clinicId).is("deceased_at", null).ilike("phone", `%${key.slice(-4)}%`).limit(50);
  const mine = (pats ?? []).filter((p) => p.phone && phoneKey(p.phone) === key).slice(0, 5);
  if (!mine.length) return `END ${clinic?.name ?? ""} : ce numéro n'est lié à aucun dossier. Présentez-vous à l'accueil pour l'enregistrer.`;
  let input = text ? text.split("*") : [];
  let patient = mine[0];
  if (mine.length > 1) {
    if (!input.length) return `CON ${clinic?.name}\nPour qui ?\n${mine.map((p, i) => `${i + 1}. ${p.first_name} ${p.last_name.charAt(0)}.`).join("\n")}`;
    const k = Number(input[0]) - 1;
    if (!mine[k]) return "END Choix invalide.";
    patient = mine[k]; input = input.slice(1);
  }
  if (!input.length) return `CON ${clinic?.name}\n1. Prendre rendez-vous\n2. Mes rendez-vous\n3. Adresse et téléphone`;
  const [menu, ...rest] = input;

  if (menu === "3") return `END ${clinic?.name}\n${clinic?.address ?? ""}\nTél. ${clinic?.phone ?? "—"}`;

  if (menu === "2") {
    const { data: rdv } = await db.from("appointments").select("id, start_at, doctor:profiles!appointments_doctor_id_fkey(full_name)")
      .eq("patient_id", patient.id).eq("status", "prevu").gt("start_at", new Date().toISOString()).order("start_at").limit(3);
    const list = (rdv ?? []) as unknown as { id: string; start_at: string; doctor: { full_name: string } | null }[];
    if (!list.length) return "END Aucun rendez-vous à venir.";
    const line = (a: (typeof list)[number]) => `${dayLabel(new Date(a.start_at))} ${hhmm(new Date(a.start_at))} ${a.doctor?.full_name ?? ""}`;
    if (!rest.length) return `CON Vos rendez-vous :\n${list.map((a, i) => `${i + 1}. ${line(a)}`).join("\n")}\nTapez le numéro pour annuler, 0 pour quitter`;
    if (rest[0] === "0") return "END Au revoir.";
    const a = list[Number(rest[0]) - 1];
    if (!a) return "END Choix invalide.";
    if (rest.length === 1) return `CON Annuler le rendez-vous du ${line(a)} ?\n1. Oui\n2. Non`;
    if (rest[1] !== "1") return "END Rendez-vous conservé.";
    const { error } = await db.rpc("cancel_online", { p_clinic: clinicId, p_patient: patient.id, p_appointment: a.id });
    return error ? `END ${error.message}` : "END Rendez-vous annulé.";
  }

  if (menu === "1") {
    const today = new Date();
    const { data } = await db.rpc("free_slots", { p_clinic: clinicId, p_doctor: null, p_from: ymd(today), p_days: 14 });
    const slots = (data ?? []) as Slot[];
    const docIds = [...new Set(slots.map((s) => s.doctor_id))].slice(0, 8);
    if (!docIds.length) return "END Aucun créneau disponible dans les 14 prochains jours. Appelez l'établissement.";
    const { data: docs } = await db.from("profiles").select("id, full_name").in("id", docIds);
    const docName = (id: string) => docs?.find((d) => d.id === id)?.full_name ?? "Médecin";
    if (!rest.length) return `CON Avec quel médecin ?\n${docIds.map((id, i) => `${i + 1}. ${docName(id)}`).join("\n")}`;
    const doc = docIds[Number(rest[0]) - 1];
    if (!doc) return "END Choix invalide.";
    const mineSlots = slots.filter((s) => s.doctor_id === doc);
    const days = [...new Set(mineSlots.map((s) => s.start_at.slice(0, 10)))].slice(0, 7);
    if (rest.length === 1) return `CON ${docName(doc)} — quel jour ?\n${days.map((d, i) => `${i + 1}. ${dayLabel(new Date(`${d}T12:00:00Z`))}`).join("\n")}`;
    const day = days[Number(rest[1]) - 1];
    if (!day) return "END Choix invalide.";
    const times = mineSlots.filter((s) => s.start_at.slice(0, 10) === day).slice(0, 8);
    if (rest.length === 2) return `CON ${dayLabel(new Date(`${day}T12:00:00Z`))} — quelle heure ?\n${times.map((s, i) => `${i + 1}. ${hhmm(new Date(s.start_at))}`).join("\n")}`;
    const slot = times[Number(rest[2]) - 1];
    if (!slot) return "END Choix invalide.";
    const when = `${dayLabel(new Date(slot.start_at))} à ${hhmm(new Date(slot.start_at))}`;
    if (rest.length === 3) return `CON Rendez-vous avec ${docName(doc)} le ${when} ?\n1. Confirmer\n2. Annuler`;
    if (rest[3] !== "1") return "END Aucun rendez-vous pris.";
    const { error } = await db.rpc("book_online", { p_clinic: clinicId, p_patient: patient.id, p_doctor: doc, p_start: slot.start_at, p_source: "ussd", p_reason: null });
    return error ? `END ${error.message}` : `END Rendez-vous confirmé avec ${docName(doc)} le ${when}. Présentez-vous 15 min avant. ${clinic?.name ?? ""}`;
  }
  return "END Choix invalide.";
}
