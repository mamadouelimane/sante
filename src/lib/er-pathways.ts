// Lot 110 : filières temps-dépendantes des urgences.
export type Step = { key: string; label: string; target?: number; value?: string; note?: string; danger?: boolean };
export const PATHWAYS: Record<string, { label: string; ref: string; onset: boolean; steps: Step[] }> = {
  sepsis: { label: "Sepsis", ref: "Surviving Sepsis Campaign 2021 · paquet de la 1re heure", onset: false, steps: [
    { key: "lactate", label: "Lactate", target: 60, value: "mmol/l" },
    { key: "hemocultures", label: "Hémocultures (avant l'antibiotique)", target: 45 },
    { key: "antibiotiques", label: "Antibiotique à large spectre", target: 60, value: "Molécule et dose", note: "Si sans hémocultures : justification", danger: true },
    { key: "remplissage", label: "Remplissage 30 ml/kg (hypotension ou lactate ≥ 4)", target: 180, value: "Volume (ml)" },
    { key: "vasopresseurs", label: "Vasopresseur si PAM < 65 après remplissage", value: "Molécule et débit" },
    { key: "lactate_controle", label: "Lactate de contrôle (si initial > 2)", target: 360, value: "mmol/l" },
  ] },
  avc: { label: "AVC", ref: "AHA/ASA 2019 · imagerie ≤ 25 min, thrombolyse ≤ 60 min et ≤ 4 h 30", onset: true, steps: [
    { key: "glycemie", label: "Glycémie capillaire", target: 15, value: "g/l" },
    { key: "imagerie", label: "Scanner ou IRM cérébrale", target: 25 },
    { key: "nihss", label: "Score NIHSS", target: 30, value: "0 à 42" },
    { key: "thrombolyse", label: "Thrombolyse IV", target: 60, value: "Produit et dose", note: "Contre-indications vérifiées", danger: true },
    { key: "avis_neuro", label: "Avis neurologique (télé-AVC)" },
    { key: "thrombectomie", label: "Transfert pour thrombectomie", value: "Centre receveur" },
  ] },
  sca: { label: "Syndrome coronarien", ref: "ESC 2023 · ECG ≤ 10 min, fibrinolyse ≤ 30 min", onset: true, steps: [
    { key: "ecg", label: "ECG 12 dérivations", target: 10, value: "Résultat (ST+, ST−, normal)" },
    { key: "troponine", label: "Troponine", target: 60, value: "Valeur" },
    { key: "aspirine", label: "Aspirine 150–300 mg", target: 30 },
    { key: "avis_cardio", label: "Avis cardiologique" },
    { key: "fibrinolyse", label: "Fibrinolyse (ST+ sans angioplastie < 120 min)", target: 30, value: "Produit", note: "Contre-indications vérifiées", danger: true },
    { key: "angioplastie", label: "Transfert pour angioplastie", value: "Centre receveur" },
  ] },
  trauma: { label: "Traumatisé grave", ref: "ATLS 10e éd. · CRASH-2 (acide tranexamique ≤ 3 h)", onset: true, steps: [
    { key: "abcde", label: "Bilan primaire ABCDE", target: 15, value: "Lésions menaçantes" },
    { key: "fast", label: "Échographie FAST", target: 30, value: "Résultat" },
    { key: "acide_tranexamique", label: "Acide tranexamique 1 g", value: "Dose", danger: true },
    { key: "transfusion", label: "Transfusion (protocole massif si besoin)", value: "Produits" },
    { key: "scanner", label: "Scanner corps entier", target: 60 },
    { key: "bloc", label: "Bloc opératoire ou transfert", value: "Destination" },
  ] },
  etat: { label: "Enfant gravement malade", ref: "OMS · Triage et traitement d'urgence (ETAT)", onset: false, steps: [
    { key: "signes_urgence", label: "Signes d'urgence (voies aériennes, respiration, circulation, coma, convulsions, déshydratation)", target: 5, value: "Signes présents" },
    { key: "glycemie", label: "Glycémie (hypoglycémie < 0,45 g/l : sérum glucosé 10 %)", target: 15, value: "g/l" },
    { key: "oxygene", label: "Oxygène si SpO2 < 90 %", value: "Débit" },
    { key: "bolus", label: "Remplissage (choc) ou réhydratation", value: "Volume" },
    { key: "antibiotique", label: "Antibiotique si sepsis ou méningite", value: "Molécule et dose" },
    { key: "transfert", label: "Hospitalisation ou transfert", value: "Service" },
  ] },
};
/** Délai cible de prise en charge et de réévaluation par niveau de tri (minutes). */
export const REEVAL: Record<number, number> = { 1: 15, 2: 15, 3: 60, 4: 120, 5: 240 };
export const SATURATION: Record<string, { label: string; tone: "ok" | "warn" | "danger" }> = {
  normal: { label: "Activité normale", tone: "ok" }, tension: { label: "Tension", tone: "warn" }, saturation: { label: "Saturation", tone: "danger" },
};
