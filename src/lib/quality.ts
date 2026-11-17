/** Qualité et gestion des risques : libellés. */
type Tone = "neutral" | "ok" | "warn" | "danger" | "info" | "primary";

export const CATEGORY: Record<string, string> = {
  chute: "Chute de patient", medicament: "Erreur ou événement médicamenteux", infection: "Infection associée aux soins", identitovigilance: "Erreur d'identité du patient",
  escarre: "Escarre acquise", transfusion: "Incident transfusionnel", materiel: "Défaillance d'un matériel", soins: "Retard ou défaut de soins",
  agression: "Agression, violence", fugue: "Fugue ou sortie contre avis", deces_inattendu: "Décès inattendu", autre: "Autre",
};
export const SEVERITY: Record<number, { label: string; hint: string; tone: Tone }> = {
  1: { label: "1 — Mineur", hint: "Sans conséquence pour le patient", tone: "neutral" },
  2: { label: "2 — Significatif", hint: "Surveillance ou soins supplémentaires", tone: "info" },
  3: { label: "3 — Majeur", hint: "Traitement ou prolongation de séjour", tone: "warn" },
  4: { label: "4 — Critique", hint: "Mise en jeu du pronostic vital, séquelle", tone: "danger" },
  5: { label: "5 — Catastrophique", hint: "Décès ou séquelle grave définitive", tone: "danger" },
};
export const INC_STATUS: Record<string, { label: string; tone: Tone }> = {
  declare: { label: "À analyser", tone: "warn" }, en_analyse: { label: "En analyse", tone: "info" }, actions: { label: "Plan d'actions", tone: "primary" },
  clos: { label: "Clos", tone: "ok" }, classe: { label: "Classé sans suite", tone: "neutral" },
};
export const SITE: Record<string, string> = {
  site_operatoire: "Infection du site opératoire", urinaire: "Infection urinaire (sur sonde)", pneumopathie: "Pneumopathie (sous ventilation)",
  bacteriemie: "Bactériémie", catheter: "Infection sur cathéter", autre: "Autre site",
};
/** Facteurs contributifs (grille ALARM). */
export const CAUSES: Record<string, string> = {
  patient: "Patient (état, antécédents, communication)", tache: "Tâche (protocole absent ou inadapté)", individu: "Individu (connaissances, fatigue)",
  equipe: "Équipe (communication, transmissions)", environnement: "Environnement (locaux, matériel, effectifs)", organisation: "Organisation et management",
  institution: "Contexte institutionnel (ressources, politique)",
};
export const ACTION_STATUS: Record<string, { label: string; tone: Tone }> = {
  a_faire: { label: "À faire", tone: "warn" }, en_cours: { label: "En cours", tone: "info" }, fait: { label: "Faite", tone: "ok" }, abandonne: { label: "Abandonnée", tone: "neutral" },
};
export type Indicators = { total: number; graves: number; par_categorie: Record<string, number>; par_gravite: Record<string, number>; journees: number; ias: number; bmr: number;
  chutes: number; evitables: number; delai_analyse_jours: number | null; non_analyses: number; actions_en_retard: number };
