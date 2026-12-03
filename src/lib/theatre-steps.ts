// Bloc en temps réel : étapes horodatées d'une intervention, statut affiché aux familles, retards.

export const STEPS = [
  ["arrived_at", "Arrivée au bloc"], ["in_room_at", "Entrée en salle"], ["induction_at", "Induction"], ["incision_at", "Incision"],
  ["closure_at", "Fermeture"], ["out_room_at", "Sortie de salle"], ["pacu_in_at", "Entrée en salle de réveil"], ["pacu_out_at", "Sortie de salle de réveil"],
] as const;
export type StepKey = (typeof STEPS)[number][0];
export type Timed = { status: string; scheduled_at: string; duration_min: number | null } & Partial<Record<StepKey, string | null>>;

/** dernière étape franchie (index dans STEPS), -1 si aucune */
export const stepIndex = (s: Timed) => STEPS.reduce((acc, [k], i) => (s[k] ? i : acc), -1);
export const nextStep = (s: Timed): StepKey | null => (s.status === "annulee" ? null : (STEPS[stepIndex(s) + 1]?.[0] ?? null));

/** Ce que voit la famille : jamais de détail médical. */
export function familyStatus(s: Timed): { label: string; tone: "neutral" | "info" | "warn" | "ok" } {
  if (s.status === "annulee") return { label: "Renseignez-vous à l'accueil", tone: "neutral" };
  if (s.pacu_out_at) return { label: "Retour en chambre", tone: "ok" };
  if (s.pacu_in_at) return { label: "En salle de réveil", tone: "ok" };
  if (s.out_room_at || s.closure_at) return { label: "Intervention terminée", tone: "ok" };
  if (s.incision_at || s.induction_at || s.in_room_at) return { label: "Intervention en cours", tone: "warn" };
  if (s.arrived_at) return { label: "Au bloc, en préparation", tone: "info" };
  return { label: "Pas encore au bloc", tone: "neutral" };
}

/** Retard sur le programme (minutes) : entrée en salle attendue à l'heure prévue, fin attendue après la durée prévue. */
export function delay(s: Timed, now = Date.now()): { kind: "entree" | "duree"; minutes: number } | null {
  if (s.status === "annulee" || s.status === "terminee") return null;
  const planned = +new Date(s.scheduled_at);
  if (!s.in_room_at) { const m = Math.round((now - planned) / 60_000); return m > 15 ? { kind: "entree", minutes: m } : null; }
  if (!s.out_room_at && s.duration_min) { const m = Math.round((now - +new Date(s.in_room_at) - s.duration_min * 60_000) / 60_000); return m > 15 ? { kind: "duree", minutes: m } : null; }
  return null;
}
