/** Pilotage de la direction : structure du rapport mensuel consolidé. */
export type Report = {
  mois: string;
  activite: Record<string, number | null>; finances: Record<string, number>; rh: Record<string, number>;
  qualite: Record<string, number>; pharmacie: Record<string, number>; equipements: Record<string, number | null>; achats: Record<string, number>;
};
type Fmt = "n" | "fcfa" | "pct" | "j";
export const SECTIONS: { key: keyof Omit<Report, "mois">; title: string; rows: [string, string, Fmt, boolean?][] }[] = [
  { key: "activite", title: "Activité médicale", rows: [
    ["consultations", "Consultations externes", "n"], ["nouveaux_patients", "Nouveaux patients", "n"], ["urgences", "Passages aux urgences", "n"],
    ["urgences_graves", "dont urgences graves (tri 1-2)", "n"], ["admissions", "Admissions", "n"], ["sorties", "Sorties", "n"], ["journees", "Journées d'hospitalisation", "n"],
    ["dms", "Durée moyenne de séjour", "j"], ["taux_occupation", "Taux d'occupation des lits", "pct"], ["deces", "Décès", "n", true], ["mortalite", "Taux de mortalité hospitalière", "pct", true],
    ["interventions", "Interventions chirurgicales", "n"], ["accouchements", "Accouchements", "n"], ["examens_labo", "Examens de laboratoire validés", "n"], ["examens_imagerie", "Examens d'imagerie validés", "n"]] },
  { key: "finances", title: "Finances", rows: [
    ["facture", "Chiffre d'affaires facturé", "fcfa"], ["part_organismes", "dont part des organismes", "fcfa"], ["gratuites", "dont gratuités de l'État", "fcfa"], ["encaisse", "Encaissements des patients", "fcfa"],
    ["regle_organismes", "Règlements des organismes", "fcfa"], ["creances_patients", "Créances patients (à date)", "fcfa", true], ["creances_organismes", "Créances organismes (à date)", "fcfa", true],
    ["depenses", "Dépenses fournisseurs", "fcfa", true], ["masse_salariale", "Masse salariale (coût employeur)", "fcfa", true],
    ["produits_comptables", "Produits comptabilisés", "fcfa"], ["charges_comptables", "Charges comptabilisées", "fcfa", true]] },
  { key: "rh", title: "Ressources humaines", rows: [
    ["effectif", "Effectif actif", "n"], ["entrees", "Recrutements", "n"], ["sorties", "Départs", "n", true], ["jours_maladie", "Jours d'arrêt maladie", "n", true], ["cdd_echeance_60j", "CDD à échéance sous 60 jours", "n", true]] },
  { key: "qualite", title: "Qualité et sécurité des soins", rows: [
    ["evenements", "Événements indésirables déclarés", "n"], ["graves", "dont graves", "n", true], ["ias", "Infections associées aux soins", "n", true], ["chutes", "Chutes", "n", true],
    ["non_analyses", "Événements non analysés (à date)", "n", true], ["actions_en_retard", "Actions correctives en retard", "n", true]] },
  { key: "pharmacie", title: "Pharmacie", rows: [
    ["valeur_stock", "Valeur du stock", "fcfa"], ["ruptures", "Médicaments en rupture", "n", true], ["sous_seuil", "Médicaments sous le seuil de commande", "n", true],
    ["lots_perimes", "Lots périmés encore en stock", "n", true], ["valeur_peremption_90j", "Valeur périmant sous 90 jours", "fcfa", true]] },
  { key: "equipements", title: "Équipements", rows: [
    ["total", "Équipements en service", "n"], ["en_panne", "En panne ou hors service", "n", true], ["vitaux_en_panne", "Équipements vitaux indisponibles", "n", true],
    ["disponibilite_vitaux", "Disponibilité des équipements vitaux", "pct"], ["ot_ouverts", "Ordres de travail ouverts", "n", true], ["preventif_en_retard", "Maintenances préventives en retard", "n", true]] },
  { key: "achats", title: "Achats", rows: [
    ["commandes", "Bons de commande émis", "n"], ["montant_commande", "Montant commandé", "fcfa"], ["a_viser", "Commandes à viser", "n", true],
    ["livraisons_en_retard", "Livraisons en retard", "n", true], ["demandes_en_attente", "Demandes d'achat en attente", "n", true]] },
];

export function fmt(v: number | null | undefined, f: Fmt) {
  if (v === null || v === undefined) return "—";
  const n = Number(v).toLocaleString("fr-FR", { maximumFractionDigits: 1 }).replace(/ /g, " ");
  return f === "fcfa" ? `${n} FCFA` : f === "pct" ? `${n} %` : f === "j" ? `${n} j` : n;
}

/** Points d'attention : ce que la direction doit traiter en priorité. */
export function alerts(r: Report): { level: "danger" | "warn"; text: string; href: string }[] {
  const a: { level: "danger" | "warn"; text: string; href: string }[] = [];
  const n = (x: number | null | undefined) => Number(x ?? 0);
  if (n(r.equipements.vitaux_en_panne)) a.push({ level: "danger", text: `${r.equipements.vitaux_en_panne} équipement(s) vital(aux) indisponible(s)`, href: "/maintenance/equipements" });
  if (n(r.pharmacie.ruptures)) a.push({ level: "danger", text: `${r.pharmacie.ruptures} médicament(s) en rupture de stock`, href: "/pharmacie" });
  if (n(r.qualite.graves)) a.push({ level: "danger", text: `${r.qualite.graves} événement(s) indésirable(s) grave(s) ce mois`, href: "/qualite/evenements" });
  if (n(r.pharmacie.lots_perimes)) a.push({ level: "warn", text: `${r.pharmacie.lots_perimes} lot(s) périmé(s) encore en stock`, href: "/pharmacie" });
  if (n(r.qualite.actions_en_retard)) a.push({ level: "warn", text: `${r.qualite.actions_en_retard} action(s) qualité en retard`, href: "/qualite/plan-actions" });
  if (n(r.equipements.preventif_en_retard)) a.push({ level: "warn", text: `${r.equipements.preventif_en_retard} maintenance(s) préventive(s) en retard`, href: "/maintenance" });
  if (n(r.achats.a_viser)) a.push({ level: "warn", text: `${r.achats.a_viser} bon(s) de commande à viser`, href: "/achats" });
  if (n(r.achats.livraisons_en_retard)) a.push({ level: "warn", text: `${r.achats.livraisons_en_retard} livraison(s) fournisseur en retard`, href: "/achats" });
  if (n(r.rh.cdd_echeance_60j)) a.push({ level: "warn", text: `${r.rh.cdd_echeance_60j} CDD arrivant à échéance sous 60 jours`, href: "/rh" });
  if (n(r.qualite.non_analyses)) a.push({ level: "warn", text: `${r.qualite.non_analyses} événement(s) indésirable(s) en attente d'analyse`, href: "/qualite" });
  return a;
}

export function prevMonth(m: string) {
  const d = new Date(`${m.slice(0, 7)}-01T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() - 1);
  return d.toISOString().slice(0, 7);
}
export function monthTitle(m: string) {
  const s = new Date(`${m.slice(0, 7)}-01T12:00:00Z`).toLocaleDateString("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" });
  return s.charAt(0).toUpperCase() + s.slice(1);
}
