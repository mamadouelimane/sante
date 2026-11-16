import type { Role } from "./store";

export type Domain = { id: string; name: string; color: string; icon: string };
export const DOMAINS: Domain[] = [
  { id: "patient", name: "Parcours patient", color: "#0b6b55", icon: "◉" },
  { id: "soins", name: "Soins et dossier médical", color: "#1d5fa8", icon: "✚" },
  { id: "medtech", name: "Médico-technique", color: "#7a5bc4", icon: "⚗" },
  { id: "finances", name: "Finances", color: "#c9822b", icon: "₣" },
  { id: "logistique", name: "Logistique et achats", color: "#8a6d3b", icon: "▣" },
  { id: "technique", name: "Technique et patrimoine", color: "#5b6862", icon: "⚙" },
  { id: "rh", name: "Ressources humaines", color: "#9b2c55", icon: "☺" },
  { id: "pilotage", name: "Pilotage, qualité, recherche", color: "#137a3f", icon: "▤" },
  { id: "plateforme", name: "Plateforme nationale", color: "#17201c", icon: "◎" },
];

export type Mod = { id: string; domain: string; name: string; phase: 1 | 2 | 3; pitch: string; points: string[]; roles?: Role[] };

export const MODULES: Mod[] = [
  // ---- Parcours patient (7)
  { id: "identite", domain: "patient", name: "Identité patient", phase: 1, pitch: "Un patient, un identifiant unique, rattaché au numéro national et au DPI.", points: ["Recherche par nom, téléphone, IPP ou NIN", "Détection automatique des doublons", "Identité transmise au DPI national"] },
  { id: "admission", domain: "patient", name: "Admission et droits", phase: 1, pitch: "Admettre un patient et vérifier ses droits CSU, IPM ou assurance en temps réel.", points: ["Vérification des droits en un clic", "Part assurée et part patient calculées", "Attribution d'un lit libre"] },
  { id: "rendez-vous", domain: "patient", name: "Rendez-vous et agendas", phase: 1, pitch: "Agendas par médecin, rappels SMS et WhatsApp, prise de rendez-vous en ligne.", points: ["Vue du jour par médecin", "Rappels automatiques", "Taux d'absence suivi"] },
  { id: "file-attente", domain: "patient", name: "File d'attente", phase: 1, pitch: "Tickets, écrans d'appel et temps d'attente mesuré par service.", points: ["Appel du patient suivant", "Écran d'affichage en salle", "Temps d'attente moyen en direct"] },
  { id: "lits", domain: "patient", name: "Gestion des lits", phase: 1, pitch: "Occupation des lits en temps réel, transferts et sorties.", points: ["Plan des lits par service", "Sorties prévues du jour", "Taux d'occupation instantané"] },
  { id: "reference", domain: "patient", name: "Référence et contre-référence", phase: 2, pitch: "Transférer un patient vers une autre structure avec son dossier.", points: ["Dossier transmis à l'arrivée", "Suivi de la prise en charge", "Retour d'information à la structure d'origine"] },
  { id: "portail", domain: "patient", name: "Portail et application patient", phase: 2, pitch: "Le patient consulte ses résultats, ses ordonnances et paie depuis son téléphone.", points: ["Résultats et ordonnances", "Paiement Wave et Orange Money", "Prise de rendez-vous"] },
  // ---- Soins (15)
  { id: "dossier", domain: "soins", name: "Dossier patient informatisé", phase: 1, pitch: "Toute l'histoire médicale du patient sur un seul écran.", points: ["Allergies et antécédents en alerte", "Chronologie des passages", "Résultats, ordonnances et factures liés"] },
  { id: "consultations", domain: "soins", name: "Consultations externes", phase: 1, pitch: "Consultation complète : constantes, examen, diagnostic CIM-11, ordonnance, examens.", points: ["Modèles par spécialité", "Diagnostic codé CIM-11", "Ordonnance et examens en un geste"] },
  { id: "urgences", domain: "soins", name: "Urgences", phase: 1, pitch: "Tri par niveau de gravité et suivi de chaque patient du box à l'orientation.", points: ["Tri en 5 niveaux", "Temps d'attente par niveau", "Orientation vers un service"] },
  { id: "hospitalisation", domain: "soins", name: "Hospitalisation et soins infirmiers", phase: 1, pitch: "Plan de soins, transmissions et surveillance des patients hospitalisés.", points: ["Plan de soins du jour", "Transmissions infirmières", "Alertes de surveillance"] },
  { id: "prescription", domain: "soins", name: "Prescription connectée", phase: 1, pitch: "Prescription électronique avec contrôle des allergies et des interactions.", points: ["Alerte allergie bloquante", "Interactions médicamenteuses", "Transmission directe à la pharmacie"] },
  { id: "administration", domain: "soins", name: "Circuit du médicament au lit", phase: 2, pitch: "Chaque dose administrée est tracée et vérifiée par code-barres.", points: ["Plan d'administration horaire", "Double contrôle patient et médicament", "Doses oubliées signalées"] },
  { id: "bloc", domain: "soins", name: "Bloc opératoire", phase: 2, pitch: "Programme des salles et checklist de sécurité chirurgicale de l'OMS.", points: ["Planning par salle", "Checklist OMS en 3 temps", "Comptes rendus opératoires"] },
  { id: "reanimation", domain: "soins", name: "Réanimation et soins intensifs", phase: 3, pitch: "Surveillance continue des patients les plus graves.", points: ["Constantes en continu", "Scores de gravité", "Alertes de dégradation"] },
  { id: "maternite", domain: "soins", name: "Mère et enfant", phase: 1, pitch: "Consultations prénatales, partogramme numérique, accouchement et nouveau-né.", points: ["Partogramme avec ligne d'alerte OMS", "Déclaration des naissances", "Suivi CPN et vaccination"] },
  { id: "specialites", domain: "soins", name: "Spécialités", phase: 2, pitch: "Modules dédiés : dialyse, oncologie, cardiologie, ophtalmologie, psychiatrie…", points: ["Séances de dialyse", "Cures de chimiothérapie", "Dossiers de spécialité"] },
  { id: "programmes", domain: "soins", name: "Programmes prioritaires", phase: 2, pitch: "Suivi des patients VIH, tuberculose, paludisme, diabète et hypertension.", points: ["Cohortes et perdus de vue", "Indicateurs nationaux", "Rappels de suivi"] },
  { id: "nutrition", domain: "soins", name: "Nutrition et diététique", phase: 2, pitch: "Régimes prescrits, repas commandés et dépistage de la malnutrition.", points: ["Régimes par patient", "Commandes à la cuisine", "Dépistage de la malnutrition"] },
  { id: "telemedecine", domain: "soins", name: "Télémédecine", phase: 2, pitch: "Avis d'un spécialiste de Dakar pour un patient d'une région, sans transfert.", points: ["Téléconsultation", "Télé-expertise sur dossier", "Lecture d'imagerie à distance"] },
  { id: "aide-decision", domain: "soins", name: "Aide à la décision clinique", phase: 3, pitch: "Protocoles OMS et nationaux, alertes et scores de risque au moment de soigner.", points: ["Protocoles SMART de l'OMS", "Alertes cliniques", "Scores de risque"] },
  { id: "deces", domain: "soins", name: "Décès et morgue", phase: 2, pitch: "Certificat de décès électronique avec cause codée et gestion de la morgue.", points: ["Certificat électronique", "Cause codée CIM", "Transmission à l'état civil"] },
  // ---- Médico-technique (6)
  { id: "laboratoire", domain: "medtech", name: "Laboratoire", phase: 1, pitch: "De la demande au résultat validé, avec alerte immédiate sur les valeurs critiques.", points: ["Liste de travail par statut", "Valeurs hors normes signalées", "Résultats envoyés au dossier et au DPI"] },
  { id: "banque-sang", domain: "medtech", name: "Banque de sang", phase: 2, pitch: "Poches, groupes, compatibilité et traçabilité de chaque transfusion.", points: ["Stock par groupe", "Péremptions", "Traçabilité donneur-receveur"] },
  { id: "anapath", domain: "medtech", name: "Anatomopathologie", phase: 3, pitch: "Suivi des prélèvements et des comptes rendus d'anatomopathologie.", points: ["Prélèvements suivis", "Délais de rendu", "Comptes rendus structurés"] },
  { id: "imagerie", domain: "medtech", name: "Imagerie (RIS et PACS)", phase: 2, pitch: "Planning des examens, comptes rendus et images accessibles au prescripteur.", points: ["Planning par appareil", "Comptes rendus", "Images DICOM consultables"] },
  { id: "pharmacie", domain: "medtech", name: "Pharmacie hospitalière", phase: 1, pitch: "Dispensation des ordonnances, stocks et péremptions.", points: ["Ordonnances à dispenser", "Stupéfiants tracés", "Commandes à la SEN-PNA"] },
  { id: "sterilisation", domain: "medtech", name: "Stérilisation", phase: 3, pitch: "Traçabilité des boîtes d'instruments et des cycles de stérilisation.", points: ["Cycles enregistrés", "Boîtes suivies jusqu'au bloc", "Non-conformités"] },
  // ---- Finances (6)
  { id: "facturation", domain: "finances", name: "Tarification et facturation", phase: 1, pitch: "Facture calculée à l'acte selon la grille du payeur : consultations, examens, séjours, devis et avoirs.", points: ["Catalogue de 45 actes et forfaits, 4 grilles tarifaires", "Compte de séjour alimenté automatiquement", "Cautions, remises motivées, devis, avoirs", "Facture imprimable avec code de vérification"] },
  { id: "tiers-payant", domain: "finances", name: "Tiers payant (CSU, IPM, assurances)", phase: 1, pitch: "Demandes de remboursement électroniques, bordereaux, rapprochement des virements et balance âgée.", points: ["Bordereaux générés par organisme", "Rapprochement automatique des virements", "Balance âgée et relances", "Conventions et plafonds par organisme"] },
  { id: "caisse", domain: "finances", name: "Caisse et paiements", phase: 1, pitch: "Encaissement en espèces, Wave, Orange Money ou carte, avec session, billetage et clôture.", points: ["Paiement mobile intégré", "Paiement partiel, monnaie rendue, reçu", "Billetage et écart de caisse", "Remboursement des avoirs"] },
  { id: "gratuites", domain: "finances", name: "Gratuités et exonérations", phase: 1, pitch: "Plan Sésame, moins de 5 ans, césariennes, dialyse : suivies et remboursables par l'État.", points: ["Montants par programme", "Justificatifs", "Demandes de remboursement à l'État"] },
  { id: "plan-sesame", domain: "finances", name: "Plan Sésame (60 ans et plus)", phase: 1, pitch: "La gratuité des soins des personnes âgées : éligibilité, carte, prestations et remboursement par l'État.", points: ["Éligibilité vérifiée à l'accueil (âge, NIN, autre couverture)", "Carte Sésame imprimable", "Prestations justifiées à 100 %", "Dossiers mensuels et suivi des arriérés de l'État"] },
  { id: "comptabilite", domain: "finances", name: "Comptabilité et budget", phase: 2, pitch: "Écritures générées automatiquement, grand livre, balance, budget et compte de résultat.", points: ["Aucune saisie : tout vient de la facturation et de la caisse", "Balance toujours équilibrée", "Budget voté, engagé, liquidé", "Référentiel SYSCOHADA"] },
  { id: "couts", domain: "finances", name: "Coûts et performance", phase: 3, pitch: "Coût par séjour, par service et par pathologie.", points: ["Coût moyen d'un séjour", "Recettes et charges par service", "Contrats de performance"] },
  { id: "tarifs", domain: "finances", name: "Nomenclature et tarifs", phase: 1, pitch: "Le catalogue officiel des actes et forfaits, avec une grille par type de payeur.", points: ["Tarif public, CSU, IPM, assurances", "Forfaits (accouchement, césarienne, chirurgie)", "Simulateur du reste à charge", "Historique des tarifs et textes de référence"] },
  { id: "recouvrement", domain: "finances", name: "Recouvrement des créances", phase: 1, pitch: "Les impayés des patients sont suivis, relancés et étalés, avec le service social.", points: ["Relance SMS avec lien de paiement", "Échéanciers", "Ancienneté des créances", "Enquête sociale pour les indigents"] },
  { id: "tresorerie", domain: "finances", name: "Trésorerie", phase: 2, pitch: "Les soldes de la caisse, de la banque et des comptes Wave et Orange Money, et la prévision à 13 semaines.", points: ["Soldes en temps réel", "Reversements au Trésor", "Prévision de trésorerie", "Alertes de plafond"] },
  { id: "pilotage-financier", domain: "finances", name: "Tableau de bord financier", phase: 2, pitch: "Facturé, encaissé, créances et recettes par service et par payeur, pour la direction.", points: ["Facturé et encaissé", "Qui paie : CSU, IPM, État, patients", "Créances et délais", "Alertes financières"] },
  // ---- Logistique (3)
  { id: "achats", domain: "logistique", name: "Achats et marchés", phase: 2, pitch: "Des besoins à la réception, conforme au code des marchés publics.", points: ["Demandes d'achat", "Bons de commande", "Réceptions et litiges"] },
  { id: "stocks", domain: "logistique", name: "Magasins et stocks", phase: 1, pitch: "Médicaments et consommables : niveaux, ruptures et péremptions.", points: ["Alerte de rupture", "Péremptions proches", "Commande en un clic"] },
  { id: "restauration", domain: "logistique", name: "Restauration et blanchisserie", phase: 3, pitch: "Repas par régime et circuit du linge.", points: ["Repas par service", "Régimes respectés", "Linge suivi"] },
  // ---- Technique (4)
  { id: "biomedical", domain: "technique", name: "Biomédical (GMAO)", phase: 2, pitch: "Inventaire des équipements, pannes et maintenance préventive.", points: ["Équipements en panne", "Maintenances à venir", "Contrats suivis"] },
  { id: "batiments", domain: "technique", name: "Bâtiments et énergie", phase: 3, pitch: "Interventions techniques, groupes électrogènes, oxygène et eau.", points: ["Demandes d'intervention", "Autonomie en oxygène", "Groupes électrogènes"] },
  { id: "hygiene", domain: "technique", name: "Hygiène et déchets", phase: 2, pitch: "Déchets de soins, infections nosocomiales et surveillance de l'hygiène.", points: ["Déchets par filière", "Infections signalées", "Audits d'hygiène"] },
  { id: "ambulances", domain: "technique", name: "Parc automobile et ambulances", phase: 3, pitch: "Missions des ambulances, carburant et entretien.", points: ["Ambulances disponibles", "Missions en cours", "Entretien"] },
  // ---- RH (4)
  { id: "personnel", domain: "rh", name: "Dossier du personnel", phase: 2, pitch: "Effectifs, qualifications et carrières, liés au registre national iHRIS.", points: ["Effectifs par service", "Diplômes et inscriptions", "Lien iHRIS"] },
  { id: "plannings", domain: "rh", name: "Plannings et gardes", phase: 2, pitch: "Tableaux de service, gardes et absences.", points: ["Gardes de la semaine", "Absences", "Effectif minimal contrôlé"] },
  { id: "paie", domain: "rh", name: "Paie et primes", phase: 3, pitch: "Calcul des primes de motivation et interface avec la paie de l'État.", points: ["Primes par service", "Indicateurs de performance", "Export vers la solde"] },
  { id: "formation", domain: "rh", name: "Formation", phase: 3, pitch: "Plan de formation, e-learning et compétences.", points: ["Sessions planifiées", "Taux de participation", "Modules en ligne"] },
  // ---- Pilotage (7)
  { id: "tableau-de-bord", domain: "pilotage", name: "Tableau de bord de direction", phase: 1, pitch: "L'activité, les finances et la qualité de l'hôpital en temps réel.", points: ["Indicateurs du jour", "Tendances sur 12 mois", "Alertes à traiter"] },
  { id: "editions", domain: "pilotage", name: "Éditions et documents", phase: 1, pitch: "Tous les documents imprimables du logiciel, avec leur aperçu : factures, ordonnances, certificats, comptes rendus, bulletins, rapports.", points: ["60 modèles de documents", "Les mêmes éditions dans chaque module concerné", "Code de vérification sur chaque document", "Impression ou PDF en un clic, envoi sur le portail du patient"] },
  { id: "rapports-nationaux", domain: "pilotage", name: "Rapports nationaux (DHIS2)", phase: 1, pitch: "Les rapports au ministère partent automatiquement, sans ressaisie.", points: ["Rapport mensuel pré-rempli", "Maladies à déclaration obligatoire", "Envoi vers DHIS2"] },
  { id: "qualite", domain: "pilotage", name: "Qualité et sécurité", phase: 2, pitch: "Événements indésirables, plaintes et satisfaction des patients.", points: ["Déclaration en ligne", "Analyse des causes", "Satisfaction des patients"] },
  { id: "codage", domain: "pilotage", name: "Codage médical", phase: 2, pitch: "Résumés de séjour codés CIM-11, base d'un futur financement à l'activité.", points: ["Séjours à coder", "Exhaustivité du codage", "Groupes de séjours"] },
  { id: "entrepot", domain: "pilotage", name: "Entrepôt de données", phase: 3, pitch: "Données anonymisées pour l'épidémiologie et la planification.", points: ["Jeux de données anonymisés", "Requêtes autorisées", "Tableaux épidémiologiques"] },
  { id: "recherche", domain: "pilotage", name: "Recherche clinique", phase: 3, pitch: "Études, registres et consentements des participants.", points: ["Études en cours", "Inclusions", "Consentements tracés"] },
  { id: "enseignement", domain: "pilotage", name: "Enseignement", phase: 3, pitch: "Accès encadré des étudiants et cas pédagogiques anonymisés.", points: ["Étudiants par service", "Cas anonymisés", "Accès en lecture seule"] },
  // ---- Plateforme (hors 52)
  { id: "vue-nationale", domain: "plateforme", name: "Vue nationale (ministère)", phase: 1, pitch: "Le ministère voit l'activité de tous les hôpitaux équipés, région par région.", points: ["Indicateurs par région", "Occupation des lits du pays", "Alertes épidémiques"] },
  { id: "interoperabilite", domain: "plateforme", name: "Interopérabilité et hors ligne", phase: 1, pitch: "Chaque saisie alimente le DPI, DHIS2, la CSU et les IPM ; le service continue sans Internet.", points: ["Journal des échanges FHIR", "Mode hors ligne testable en direct", "Synchronisation automatique"] },
  { id: "securite", domain: "plateforme", name: "Sécurité et confidentialité", phase: 1, pitch: "Qui voit quoi, et la trace de chaque accès au dossier.", points: ["Droits par rôle", "Journal des accès", "Accès d'urgence tracé"] },
  { id: "deploiement", domain: "plateforme", name: "Déploiement national", phase: 1, pitch: "La feuille de route pour équiper les hôpitaux du pays en trois vagues, avec la formation et la gouvernance.", points: ["Calendrier sur 3 ans", "Vagues pilotes, régionales, généralisation", "Formation par métier en français et en wolof", "Données propriété de l'État, hébergées au Sénégal"] },
];

export const CORE = MODULES.filter((m) => m.domain !== "plateforme");
export const modById = (id: string) => MODULES.find((m) => m.id === id);
export const domainOf = (m: Mod) => DOMAINS.find((d) => d.id === m.domain)!;
