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

/** Score d'Aldrete modifié : 5 critères notés de 0 à 2. */
export const ALDRETE = [
  ["activity", "Motricité", ["Aucun membre", "Deux membres", "Quatre membres"]],
  ["respiration", "Respiration", ["Apnée", "Dyspnée ou respiration limitée", "Respire et tousse librement"]],
  ["circulation", "Pression artérielle", ["Écart > 50 % du préopératoire", "Écart 20 à 50 %", "Écart < 20 %"]],
  ["consciousness", "Conscience", ["Ne répond pas", "Réveillable à l'appel", "Complètement réveillé"]],
  ["saturation", "SpO₂", ["< 90 % malgré l'oxygène", "Oxygène nécessaire pour > 90 %", "> 92 % à l'air ambiant"]],
] as const;
export type PacuObs = { at: string; aldrete: number; activity: number; respiration: number; circulation: number; consciousness: number; saturation: number; pain: number | null; nausea: number | null };
/** Critères de sortie de SSPI (vérifiés aussi en base) : Aldrete ≥ 9 sans critère à 0, EVA ≤ 3, nausées ≤ 1, évaluation de moins de 30 min. */
export function pacuReady(o: PacuObs | null | undefined, now = Date.now()): string[] {
  if (!o) return ["aucune surveillance"];
  const why: string[] = [];
  if (o.aldrete < 9 || Math.min(o.activity, o.respiration, o.circulation, o.consciousness, o.saturation) === 0) why.push(`Aldrete ${o.aldrete}/10`);
  if ((o.pain ?? 0) > 3) why.push(`douleur EVA ${o.pain}`);
  if ((o.nausea ?? 0) > 1) why.push("nausées");
  if (now - +new Date(o.at) > 30 * 60_000) why.push("dernière évaluation de plus de 30 min");
  return why;
}
