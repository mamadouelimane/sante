import type { Role } from "./types";

/** Saisie et suivi d'un cas : équipe soignante. */
export const IDSR_EDIT: Role[] = ["admin", "medecin", "infirmier"];
/** Consultation des cas. */
export const IDSR_VIEW: Role[] = ["admin", "direction", "medecin", "infirmier", "qualite", "labo"];
/** Transmission au district et rapport hebdomadaire. */
export const IDSR_TRANSMIT: Role[] = ["admin", "direction", "medecin"];

export const CLASSIFICATION: Record<string, { label: string; tone: "neutral" | "warn" | "danger" | "ok" | "info" }> = {
  suspect: { label: "Suspect", tone: "warn" },
  probable: { label: "Probable", tone: "warn" },
  confirme: { label: "Confirmé", tone: "danger" },
  ecarte: { label: "Écarté", tone: "neutral" },
};
export const OUTCOME: Record<string, string> = { en_cours: "En cours de prise en charge", gueri: "Guéri", decede: "Décédé", transfere: "Transféré", perdu_de_vue: "Perdu de vue" };
export const VACCINATION: Record<string, string> = { vaccine: "Vacciné", non_vaccine: "Non vacciné", inconnu: "Statut inconnu" };

/** Semaine épidémiologique ISO (lundi → dimanche). */
export function isoWeek(d: Date = new Date()): { year: number; week: number } {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return { year: t.getUTCFullYear(), week: Math.ceil(((t.getTime() - y0.getTime()) / 86_400_000 + 1) / 7) };
}
export function weekStart(year: number, week: number): Date {
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const mon = new Date(jan4); mon.setUTCDate(jan4.getUTCDate() - ((jan4.getUTCDay() || 7) - 1) + (week - 1) * 7);
  return mon;
}
export function previousWeek(): { year: number; week: number } {
  const d = new Date(); d.setUTCDate(d.getUTCDate() - 7);
  return isoWeek(d);
}
export const weekLabel = (y: number, w: number) => {
  const s = weekStart(y, w), e = new Date(s); e.setUTCDate(s.getUTCDate() + 6);
  const f = (x: Date) => x.toISOString().slice(0, 10).split("-").reverse().join("/");
  return `Semaine ${String(w).padStart(2, "0")} de ${y} (du ${f(s)} au ${f(e)})`;
};

/** Notification immédiate non transmise depuis plus de 24 h. */
export function isLate(c: { district_status: string; detected_at: string; immediate?: boolean | null }) {
  return !!c.immediate && c.district_status === "a_transmettre" && Date.now() - new Date(c.detected_at).getTime() > 24 * 3600_000;
}

export type WeekRow = { disease_code: string; name: string; immediate: boolean; cas_0_11m: number; cas_1_4: number; cas_5_14: number; cas_15_plus: number; cas: number; deces: number; confirmes: number; alerte: boolean };
