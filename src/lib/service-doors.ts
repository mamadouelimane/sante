import type { WorkspaceKey } from "@/lib/workspaces";

/**
 * Identité de chaque espace de travail : couleur de signalétique, pictogramme, phrase d'accueil
 * et ce que l'agent y trouve. Sert à la page publique « Accès du personnel » et à la file de chaque espace.
 */
export type ServiceDoor = {
  key: WorkspaceKey;
  group: "soins" | "plateau" | "gestion" | "pilotage";
  color: string;      // couleur du panneau
  tint: string;       // fond clair associé
  picto: string;      // tracé SVG 24 × 24 (trait)
  lead: string;       // ce que fait l'espace, en une phrase
  finds: string[];    // trois choses que l'agent trouve en arrivant
  who: string;        // qui peut entrer
};

export const DOOR_GROUPS: { key: ServiceDoor["group"]; label: string; text: string }[] = [
  { key: "soins", label: "Soins", text: "Accueil des patients, consultations, urgences et services d'hospitalisation." },
  { key: "plateau", label: "Plateau technique", text: "Examens, résultats et médicaments, validés avant de partir vers les soignants." },
  { key: "gestion", label: "Gestion", text: "Encaissements, comptabilité, personnel et moyens de l'hôpital." },
  { key: "pilotage", label: "Pilotage", text: "Indicateurs, validations et réglages de l'établissement." },
];

export const DOORS: ServiceDoor[] = [
  { key: "accueil", group: "soins", color: "#1F6FB2", tint: "#E6F0F9",
    picto: "M4 21V9l8-5 8 5v12M9 21v-6h6v6M10 10h4",
    lead: "Recevoir le patient, retrouver ou créer son dossier, l'orienter vers le bon service.",
    finds: ["Les arrivées et la salle d'attente en direct", "Les rendez-vous du jour", "Les lits libres pour une admission"],
    who: "Agents d'accueil et secrétariat" },
  { key: "urgences", group: "soins", color: "#D3362B", tint: "#FBE9E7",
    picto: "M12 3v18M3 12h18M6 6l12 12M18 6 6 18",
    lead: "Trier, prendre en charge et suivre chaque patient arrivé aux urgences, sans en perdre aucun.",
    finds: ["Le tableau des urgences par niveau de tri", "Les patients en attente trop longue", "L'écran mural du service"],
    who: "Médecins et infirmiers des urgences" },
  { key: "consultation", group: "soins", color: "#16855A", tint: "#E4F3EC",
    picto: "M8 3v5a4 4 0 0 0 8 0V3M12 12v3a5 5 0 0 0 10 0v-1M22 14a1.5 1.5 0 1 0-3 0",
    lead: "Voir ses patients du jour, rédiger la consultation, prescrire et orienter.",
    finds: ["Mes patients du jour, dans l'ordre d'arrivée", "Les résultats revenus à lire", "Mon agenda et mes comptes rendus"],
    who: "Médecins et infirmiers de consultation" },
  { key: "hospitalisation", group: "soins", color: "#0B7A7A", tint: "#E2F2F2",
    picto: "M3 18V7M3 13h18v5M21 18v-3M7 13V10h5a3 3 0 0 1 3 3",
    lead: "Suivre les patients hospitalisés de son unité : soins à faire, constantes, sorties.",
    finds: ["Le plan des lits de mon unité", "Les soins et médicaments à donner maintenant", "Les sorties prévues aujourd'hui"],
    who: "Médecins et infirmiers des unités" },
  { key: "bloc", group: "soins", color: "#3D5A80", tint: "#E7ECF3",
    picto: "M4 20 14 10M14 10l3-6 3 3-6 3M4 20l3-1M10 4l2 2M18 14l2 2",
    lead: "Programmer, préparer et tracer chaque intervention, de la liste d'attente à la salle de réveil.",
    finds: ["Le programme opératoire du jour", "Les check-lists de sécurité à compléter", "La liste d'attente chirurgicale"],
    who: "Chirurgiens, anesthésistes et équipe du bloc" },
  { key: "laboratoire", group: "plateau", color: "#5A4AA6", tint: "#ECE9F6",
    picto: "M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.8 3h10.4A2 2 0 0 0 19 18l-5-9V3M7.5 14h9",
    lead: "Recevoir les prélèvements, saisir et valider les résultats, signaler les valeurs critiques.",
    finds: ["Les demandes urgentes en premier", "Les résultats à valider", "Les valeurs critiques à appeler"],
    who: "Biologistes et techniciens de laboratoire" },
  { key: "imagerie", group: "plateau", color: "#2B4C7E", tint: "#E5EAF2",
    picto: "M3 5h18v14H3zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6M7 5v2M17 5v2",
    lead: "Planifier les examens, réaliser les clichés et rendre les comptes rendus.",
    finds: ["Les examens demandés et leur urgence", "Le planning des appareils", "Les comptes rendus à signer"],
    who: "Radiologues et manipulateurs" },
  { key: "pharmacie", group: "plateau", color: "#2E7D4F", tint: "#E5F1EA",
    picto: "M10.5 3.5a5 5 0 0 1 7 7l-7 7a5 5 0 0 1-7-7zM7 10l7 7",
    lead: "Valider les ordonnances, délivrer, gérer le stock et les produits sensibles.",
    finds: ["Les ordonnances à valider", "Les ruptures et péremptions proches", "Le registre des stupéfiants"],
    who: "Pharmaciens et préparateurs" },
  { key: "caisse", group: "gestion", color: "#9A6500", tint: "#FBF1DD",
    picto: "M3 7h18v12H3zM3 11h18M7 15h4M16 3l-4 4-4-4",
    lead: "Encaisser, facturer, déduire la part des organismes et rendre la monnaie sans erreur.",
    finds: ["Les patients à facturer", "Les restes à payer", "Ma session de caisse et son solde"],
    who: "Caissiers et agents de facturation" },
  { key: "finances", group: "gestion", color: "#7A5C12", tint: "#F3EDDF",
    picto: "M4 20V10M10 20V4M16 20v-7M22 20H2",
    lead: "Tenir la comptabilité, suivre la trésorerie et les créances des organismes payeurs.",
    finds: ["Les écritures à valider", "La trésorerie du jour", "Les créances des assurances et de la CSU"],
    who: "Comptables et direction financière" },
  { key: "rh", group: "gestion", color: "#C2407D", tint: "#F8E7EF",
    picto: "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21c.8-3.6 3.6-6 7-6s6.2 2.4 7 6M17 11a3 3 0 1 0 0-6M22 20c-.5-2.4-2-4.2-4-5",
    lead: "Gérer le personnel, les plannings, les congés, les gardes et la paie.",
    finds: ["Les demandes de congé à traiter", "Les trous dans le planning", "La paie du mois"],
    who: "Service des ressources humaines" },
  { key: "support", group: "gestion", color: "#5F6F2E", tint: "#EEF1E3",
    picto: "M3 7l9-4 9 4-9 4zM3 7v10l9 4 9-4V7M12 11v10",
    lead: "Approvisionner, entretenir les équipements, suivre la qualité et les archives.",
    finds: ["Les commandes et réceptions", "Les pannes et maintenances", "Les évènements indésirables"],
    who: "Achats, biomédical, qualité, archives" },
  { key: "direction", group: "pilotage", color: "#12324A", tint: "#E4EAEF",
    picto: "M3 12h4l3-8 4 16 3-8h4",
    lead: "Piloter l'hôpital : activité, recettes, qualité et décisions à valider.",
    finds: ["Les indicateurs du jour et du mois", "Les validations en attente", "Les alertes qualité"],
    who: "Direction de l'établissement" },
  { key: "administration", group: "pilotage", color: "#0B2233", tint: "#E3E8EC",
    picto: "M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6zM9 12l2 2 4-4",
    lead: "Régler l'établissement, les comptes du personnel, la sécurité et le cloisonnement.",
    finds: ["Les comptes et leurs droits", "Le bilan des accès hors service", "Les paramètres de l'établissement"],
    who: "Administrateurs" },
];

export const DOOR = new Map(DOORS.map((d) => [d.key, d]));
