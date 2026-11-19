// Télésanté : téléconsultation (vidéo) et télé-expertise (avis d'un spécialiste à distance).
// La vidéo passe par un serveur Jitsi Meet (meet.jit.si par défaut, ou le serveur du ministère
// déclaré dans NEXT_PUBLIC_VISIO_URL) ; la plateforme ne stocke ni image ni son.

export const VISIO_URL = (process.env.NEXT_PUBLIC_VISIO_URL || "https://meet.jit.si").replace(/\/$/, "");

export function visioSrc(room: string, displayName: string) {
  const cfg = [
    "config.prejoinPageEnabled=false", "config.disableDeepLinking=true", "config.startWithVideoMuted=false",
    `userInfo.displayName=${encodeURIComponent(JSON.stringify(displayName))}`, "interfaceConfig.SHOW_JITSI_WATERMARK=false",
  ].join("&");
  return `${VISIO_URL}/${encodeURIComponent(room)}#${cfg}`;
}

export const TC_STATUS: Record<string, { label: string; tone: "ok" | "info" | "warn" | "danger" | "neutral" }> = {
  planifiee: { label: "Planifiée", tone: "info" }, en_cours: { label: "En cours", tone: "warn" }, terminee: { label: "Terminée", tone: "ok" },
  annulee: { label: "Annulée", tone: "neutral" }, absent: { label: "Patient absent", tone: "danger" },
};
export const EX_STATUS: Record<string, { label: string; tone: "ok" | "info" | "warn" | "danger" | "neutral" }> = {
  envoyee: { label: "Envoyée", tone: "info" }, en_cours: { label: "Prise en charge", tone: "warn" }, repondue: { label: "Avis rendu", tone: "ok" },
  refusee: { label: "Refusée", tone: "danger" }, annulee: { label: "Annulée", tone: "neutral" },
};
export const RECOMMENDATION: Record<string, string> = {
  avis: "Avis : poursuivre la prise en charge sur place", teleconsultation: "Téléconsultation avec le patient à prévoir",
  referer: "Référer le patient", urgence: "Évacuation en urgence",
};
export const SPECIALTIES = ["Cardiologie", "Dermatologie", "Gynécologie-obstétrique", "Pédiatrie", "Neurologie", "Pneumologie", "Néphrologie",
  "Endocrinologie", "Maladies infectieuses", "Psychiatrie", "Ophtalmologie", "ORL", "Chirurgie", "Traumatologie", "Radiologie", "Médecine interne"];

export type ExSnapshot = { sexe?: string | null; age?: number | null; initiales?: string; allergies?: string[]; first_name?: string; last_name?: string; birth_date?: string | null; phone?: string | null };
export function caseLabel(s: ExSnapshot) {
  const who = s.first_name ? `${s.first_name} ${s.last_name}` : `Patient ${s.initiales ?? ""}`.trim();
  const sex = s.sexe === "F" ? "femme" : s.sexe === "M" ? "homme" : "";
  return [who, sex, s.age !== null && s.age !== undefined ? `${s.age} ans` : ""].filter(Boolean).join(", ");
}

/** La salle s'ouvre 15 min avant l'heure prévue et se ferme 2 h après. */
export function roomOpen(at: string, now = Date.now()) {
  const t = new Date(at).getTime();
  return now >= t - 15 * 60000 && now <= t + 2 * 3600000;
}
