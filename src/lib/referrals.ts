import type { Role } from "./types";

export const REF_VIEW: Role[] = ["admin", "direction", "medecin", "infirmier", "accueil"];
export const REF_SEND: Role[] = ["admin", "medecin", "infirmier"];
export const REF_RECEIVE: Role[] = ["admin", "accueil", "medecin", "infirmier"];
export const REF_CARE: Role[] = ["admin", "medecin", "infirmier"];

export const REF_STATUS: Record<string, { label: string; tone: "neutral" | "warn" | "danger" | "ok" | "info" }> = {
  envoyee: { label: "Envoyée", tone: "warn" },
  recue: { label: "Patient accueilli", tone: "info" },
  prise_en_charge: { label: "Pris en charge", tone: "info" },
  terminee: { label: "Contre-référence faite", tone: "ok" },
  refusee: { label: "Refusée", tone: "danger" },
  annulee: { label: "Annulée", tone: "neutral" },
};
export const LEVEL: Record<string, string> = {
  poste: "Poste de santé", centre: "Centre de santé", hopital_district: "Hôpital de district", hopital_regional: "Hôpital régional",
  hopital_national: "Hôpital national (EPS 3)", prive: "Structure privée", autre: "Autre",
};
export const TRANSPORT: Record<string, string> = { ambulance: "Ambulance", personnel: "Moyen personnel", transport_commun: "Transport en commun", autre: "Autre" };

export type Snapshot = { first_name?: string; last_name?: string; sex?: string | null; birth_date?: string | null; phone?: string | null; address?: string | null; nin?: string | null; file_number?: string | null; blood_group?: string | null; allergies?: string[] };
