// Échographie obstétricale, banque de sang (qualification, chaîne du froid), ophtalmologie : libellés et calculs partagés.

export const SCAN_KIND: Record<string, string> = { datation: "Datation (1er trimestre)", morphologie: "Morphologie (2e trimestre)", croissance: "Croissance (3e trimestre)", urgence: "Urgence" };
export const SCAN_FLAG: Record<string, { label: string; tone: "danger" | "warn" | "info" }> = {
  activite_cardiaque_absente: { label: "Activité cardiaque absente", tone: "danger" },
  rythme_cardiaque: { label: "Rythme cardiaque fœtal hors 110–160", tone: "danger" },
  oligoamnios: { label: "Oligoamnios", tone: "danger" },
  hydramnios: { label: "Hydramnios", tone: "warn" },
  placenta_bas: { label: "Placenta bas inséré", tone: "danger" },
  presentation: { label: "Présentation non céphalique à terme", tone: "warn" },
  col_court: { label: "Col court (< 25 mm)", tone: "danger" },
  grossesse_multiple: { label: "Grossesse multiple", tone: "warn" },
  terme_a_corriger: { label: "Terme à corriger (écart > 5 jours)", tone: "info" },
  biometrie_petite: { label: "Biométrie inférieure au terme (> 2 semaines)", tone: "warn" },
  biometrie_grande: { label: "Biométrie supérieure au terme (> 2 semaines)", tone: "warn" },
  anomalie: { label: "Anomalie décrite", tone: "danger" },
};
export const PLACENTA: Record<string, string> = { anterieur: "Antérieur", posterieur: "Postérieur", fundique: "Fundique", lateral: "Latéral", bas_insere: "Bas inséré", praevia_recouvrant: "Prævia recouvrant" };
export const AMNIOTIC: Record<string, string> = { normal: "Normal", oligoamnios: "Oligoamnios", anamnios: "Anamnios", hydramnios: "Hydramnios" };
export const PRESENTATION: Record<string, string> = { cephalique: "Céphalique", siege: "Siège", transverse: "Transverse", variable: "Variable" };

/** 86 jours → « 12 SA + 2 j ». */
export const sa = (days: number | null | undefined) => (days == null ? "—" : `${Math.floor(days / 7)} SA + ${days % 7} j`);

export const SEROLOGY: Record<string, { label: string; tone: "ok" | "danger" | "warn" }> = {
  negatif: { label: "Négatif", tone: "ok" }, positif: { label: "Positif", tone: "danger" }, indetermine: { label: "Indéterminé", tone: "warn" },
};
export const STORAGE_KIND: Record<string, { label: string; hint: string }> = {
  refrigerateur: { label: "Réfrigérateur (concentrés de globules rouges, sang total)", hint: "Usuel : +2 à +6 °C" },
  congelateur: { label: "Congélateur (plasma frais congelé)", hint: "Usuel : −25 °C ou moins" },
  agitateur: { label: "Agitateur (concentrés de plaquettes)", hint: "Usuel : +20 à +24 °C sous agitation" },
  glaciere: { label: "Glacière de transport", hint: "Selon le produit transporté" },
};

export const GLAUCOMA_KIND: Record<string, string> = { angle_ouvert: "Glaucome à angle ouvert", angle_ferme: "Glaucome par fermeture de l'angle", hypertonie: "Hypertonie oculaire", secondaire: "Glaucome secondaire", congenital: "Glaucome congénital", suspect: "Suspicion de glaucome" };
export const CATARACT_TECH: Record<string, string> = { phaco: "Phacoémulsification", msics: "Petite incision manuelle (MSICS)", ecce: "Extracapsulaire (EEC)", autre: "Autre" };
export const CATARACT_COMPLICATION: Record<string, string> = { rupture_capsulaire: "Rupture capsulaire", perte_vitre: "Perte de vitré", oedeme_corneen: "Œdème cornéen", hypertonie: "Hypertonie", endophtalmie: "Endophtalmie", luxation_implant: "Luxation de l'implant", decollement_retine: "Décollement de rétine", autre: "Autre" };
export const CATARACT_STATUS: Record<string, { label: string; tone: "neutral" | "info" | "ok" | "warn" }> = {
  en_attente: { label: "En attente", tone: "neutral" }, opere: { label: "Opéré, suivi à faire", tone: "warn" }, suivi_fait: { label: "Résultat connu", tone: "ok" }, annule: { label: "Annulé", tone: "neutral" },
};
/** Résultat visuel après chirurgie de la cataracte, selon les catégories de l'OMS (6/18 = 0,3 ; 6/60 = 0,1). */
export const outcome = (va: number | null | undefined) => (va == null ? null : va >= 0.3 ? "bon" : va >= 0.1 ? "limite" : "mauvais");
export const OUTCOME: Record<string, { label: string; tone: "ok" | "warn" | "danger" }> = { bon: { label: "Bon (≥ 3/10)", tone: "ok" }, limite: { label: "Limite (1/10 à 3/10)", tone: "warn" }, mauvais: { label: "Mauvais (< 1/10)", tone: "danger" } };
/** Acuité décimale → « 5/10 ». */
export const av = (v: number | null | undefined) => (v == null ? "—" : v >= 0.1 ? `${Math.round(v * 10 * 10) / 10}/10`.replace(".", ",") : `${String(Math.round(v * 100) / 100).replace(".", ",")}`);
