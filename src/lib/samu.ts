// Régulation des appels d'urgence et flotte d'ambulances.
export const PRIORITY: Record<string, { label: string; text: string; tone: "danger" | "warn" | "info" | "neutral" }> = {
  P0: { label: "P0", text: "Détresse vitale : départ immédiat", tone: "danger" },
  P1: { label: "P1", text: "Urgence vitale : ambulance médicalisée", tone: "danger" },
  P2: { label: "P2", text: "Urgence relative : ambulance de secours", tone: "warn" },
  P3: { label: "P3", text: "Pas d'urgence : conseil ou orientation", tone: "info" },
};
export const DECISION: Record<string, string> = { ambulance: "Envoyer une ambulance", transfert: "Transfert vers un autre établissement", conseil: "Conseil téléphonique", orientation: "Orientation (consultation, pharmacie…)" };
export const CALL_STATUS: Record<string, { label: string; tone: "danger" | "warn" | "info" | "ok" | "neutral" }> = {
  recu: { label: "À réguler", tone: "danger" }, regule: { label: "À engager", tone: "warn" }, engage: { label: "Ambulance en route", tone: "info" },
  sur_place: { label: "Équipe sur place", tone: "info" }, transport: { label: "Transport en cours", tone: "info" }, arrive: { label: "Arrivé aux urgences", tone: "ok" },
  clos: { label: "Terminé", tone: "neutral" }, annule: { label: "Annulé", tone: "neutral" },
};
export const OUTCOME: Record<string, string> = {
  conseil_donne: "Conseil ou orientation donnés", soigne_sur_place: "Soigné sur place", refus_transport: "Refus de transport", decede: "Décédé sur place",
  fausse_alerte: "Fausse alerte", transfere_ailleurs: "Transporté vers un autre établissement", arrive_urgences: "Arrivé aux urgences",
};
export const AMB_KIND: Record<string, string> = { medicalisee: "Médicalisée", secours: "Secours", transport: "Transport sanitaire" };
export const AMB_STATUS: Record<string, { label: string; tone: "ok" | "warn" | "neutral" }> = {
  disponible: { label: "Disponible", tone: "ok" }, engagee: { label: "Engagée", tone: "warn" }, indisponible: { label: "Indisponible", tone: "neutral" },
};
export const OPEN = ["recu", "regule", "engage", "sur_place", "transport"];
export const osm = (lat: number, lng: number) => `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=16/${lat}/${lng}`;
export const minutes = (from: string, to?: string | null) => Math.max(0, Math.round(((to ? new Date(to) : new Date()).getTime() - new Date(from).getTime()) / 60000));
