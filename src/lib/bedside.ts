// Chevet : créneaux horaires des médicaments et des soins planifiés pour la journée (heure de Dakar = UTC).

export const CARE_KIND: Record<string, string> = {
  pansement: "Pansement", retournement: "Retournement / prévention escarres", glycemie: "Glycémie capillaire", perfusion: "Surveillance perfusion",
  sonde: "Sonde / drain", hygiene: "Toilette / hygiène", surveillance: "Surveillance clinique", autre: "Autre soin",
};
export const SHIFTS: Record<string, { label: string; from: number }> = {
  matin: { label: "Matin (7 h – 14 h)", from: 7 }, apres_midi: { label: "Après-midi (14 h – 21 h)", from: 14 }, nuit: { label: "Nuit (21 h – 7 h)", from: 21 },
};

/** Heures d'administration habituelles d'une fréquence prescrite ; [] = à la demande (si douleur…). */
export function slotHours(frequency: string): number[] {
  const f = frequency.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  if (/si |besoin|demande|apres chaque|dose unique/.test(f)) return [];
  const every = f.match(/toutes les (\d+) ?h/);
  if (every) { const n = Number(every[1]); if (n >= 1 && n <= 24) return Array.from({ length: Math.floor(24 / n) }, (_, i) => (6 + i * n) % 24).sort((a, b) => a - b); }
  const times = f.match(/(\d+) fois par jour/);
  const n = times ? Number(times[1]) : /matin|soir|midi/.test(f) ? 1 : 0;
  return ({ 1: [8], 2: [8, 20], 3: [8, 14, 20], 4: [0, 6, 12, 18] } as Record<number, number[]>)[n] ?? [];
}

export const dayStart = (d = new Date()) => { const x = new Date(d); x.setUTCHours(0, 0, 0, 0); return x; };
export const slotAt = (hour: number, minute = 0, d = new Date()) => { const x = dayStart(d); x.setUTCHours(hour, minute, 0, 0); return x; };
export const hhmm = (d: Date | string) => new Date(d).toISOString().slice(11, 16);

export type SlotState = "fait" | "non_fait" | "a_faire" | "en_retard" | "a_venir";
/** à faire : de 1 h avant à 1 h après ; en retard au-delà. */
export function slotState(slot: Date, done?: { status: string } | null, now = new Date()): SlotState {
  if (done) return done.status === "fait" || done.status === "donne" ? "fait" : "non_fait";
  const diff = (now.getTime() - slot.getTime()) / 60_000;
  return diff > 60 ? "en_retard" : diff >= -60 ? "a_faire" : "a_venir";
}
export const SLOT_LABEL: Record<SlotState, { label: string; tone: "ok" | "warn" | "danger" | "neutral" | "info" }> = {
  fait: { label: "Fait", tone: "ok" }, non_fait: { label: "Non fait", tone: "warn" }, a_faire: { label: "À faire", tone: "info" },
  en_retard: { label: "En retard", tone: "danger" }, a_venir: { label: "À venir", tone: "neutral" },
};

/** Début du poste en cours (pour la relève). */
export function shiftStart(shift: string, now = new Date()): Date {
  const h = SHIFTS[shift]?.from ?? 7;
  const s = slotAt(h, 0, now);
  if (s > now) s.setUTCDate(s.getUTCDate() - 1);
  return s;
}
export function currentShift(now = new Date()) {
  const h = now.getUTCHours();
  return h >= 7 && h < 14 ? "matin" : h >= 14 && h < 21 ? "apres_midi" : "nuit";
}
