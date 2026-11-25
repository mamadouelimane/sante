// Bloc opératoire : comptage, annulations, vacations, Apgar chirurgical, Clavien-Dindo.
export const COUNT_ITEMS: [string, string][] = [["compresses", "Compresses"], ["champs", "Champs abdominaux"], ["aiguilles", "Aiguilles"], ["lames", "Lames"], ["instruments", "Instruments"]];
export const CANCEL_CATEGORY: Record<string, string> = { patient: "Patient absent ou refus", non_a_jeun: "Patient non à jeun", materiel: "Matériel indisponible", anesthesie: "Contre-indication anesthésique",
  chirurgien: "Chirurgien indisponible", salle: "Salle ou personnel indisponible", urgence_prioritaire: "Urgence prioritaire", administratif: "Raison administrative", autre: "Autre" };
export const WEEKDAY: Record<number, string> = { 1: "Lundi", 2: "Mardi", 3: "Mercredi", 4: "Jeudi", 5: "Vendredi", 6: "Samedi", 7: "Dimanche" };
export const SIDE: Record<string, string> = { gauche: "Gauche", droite: "Droite", bilateral: "Bilatéral", sans_objet: "Sans objet (organe unique, ligne médiane)" };
export const apgarReading = (s: number | null) => s === null ? null : s <= 4 ? { tone: "danger" as const, text: "Risque élevé de complication majeure : surveillance rapprochée (soins continus)" }
  : s <= 6 ? { tone: "warn" as const, text: "Risque intermédiaire" } : { tone: "ok" as const, text: "Risque faible" };
export const CLAVIEN: Record<number, string> = { 1: "I · écart sans traitement spécifique", 2: "II · traitement médical", 3: "III · reprise chirurgicale, endoscopique ou radiologique",
  4: "IV · défaillance d'organe, réanimation", 5: "V · décès" };
export const MM_KIND: Record<string, string> = { complication: "Complication", reprise: "Reprise", deces: "Décès", infection: "Infection du site opératoire", autre: "Autre" };
