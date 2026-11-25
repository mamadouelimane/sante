// Formation intégrée : aide contextuelle par écran et parcours de prise en main par rôle.
// Une étape d'un parcours est cochée automatiquement dès que l'agent a réalisé l'action
// correspondante dans l'application (journal d'audit), ou manuellement par l'agent.
import type { Role } from "./types";

export type Help = { title: string; intro: string; steps: string[]; tips?: string[] };

/** Aide par préfixe d'adresse (le plus long préfixe correspondant l'emporte). */
export const HELP: Record<string, Help> = {
  "/": { title: "Tableau de bord", intro: "Vue d'ensemble de la journée selon votre rôle.", steps: ["Les compteurs mènent aux listes correspondantes.", "La cloche « Alertes » regroupe résultats critiques, références reçues et demandes d'avis."], tips: ["Le menu de gauche ne montre que les modules de votre rôle."] },
  "/patients": { title: "Patients", intro: "Recherche, création et dossier du patient.", steps: ["Cherchez d'abord le patient (nom, téléphone, n° de dossier ou NIN) pour éviter les doublons.", "« Nouveau patient » : nom, prénom, sexe, date de naissance et téléphone suffisent pour commencer.", "La carte d'identité CEDEAO peut être lue avec le lecteur ou la caméra pour remplir l'identité.", "Le dossier donne accès aux consultations, prescriptions, examens, factures et documents."], tips: ["Un doublon se fusionne depuis le dossier : aucune donnée n'est perdue."] },
  "/patients/": { title: "Dossier patient", intro: "Toute l'histoire du patient dans l'établissement.", steps: ["Les boutons en haut ouvrent les actions : consultation, bracelet, cautions, téléconsultation, portail patient…", "Les allergies saisies déclenchent une alerte à chaque prescription.", "« Portail patient » remet au patient un code pour consulter ses résultats et payer en ligne."] },
  "/rendez-vous": { title: "Rendez-vous", intro: "Agenda des médecins et rappels SMS.", steps: ["Choisissez le médecin et le jour, puis cliquez sur un créneau libre.", "Un rappel SMS part la veille si les rappels sont activés.", "À l'arrivée du patient, « Arrivé » l'ajoute à la file des consultations."] },
  "/opd": { title: "Consultations", intro: "File d'attente et consultation externe.", steps: ["Le médecin appelle le patient suivant : son numéro s'affiche sur l'écran de la salle d'attente.", "Saisissez constantes, examen, diagnostic CIM-10, puis prescription ou examens.", "Terminez la consultation pour qu'elle soit facturée et comptée dans les rapports."], tips: ["Le diagnostic se cherche en tapant quelques lettres : « palu », « HTA »…"] },
  "/urgences": { title: "Urgences", intro: "Accueil, tri et suivi des passages aux urgences.", steps: ["Enregistrez l'arrivée puis triez (niveau 1 à 5) : le délai cible s'affiche.", "Les scores (NEWS2, Glasgow…) se calculent à partir des constantes.", "En cas d'afflux massif, déclenchez le plan blanc depuis cette page."] },
  "/suivi-communautaire/agents": { title: "Agents communautaires", intro: "Les ASC et relais travaillent sans réseau sur leur téléphone.", steps: ["Créez l'agent puis son code d'activation : il le saisit une fois sur /asc.", "Confiez-lui des visites à domicile depuis « Visites à domicile » : il voit le nom et l'adresse, jamais le motif médical.", "Ses références (signes de danger) arrivent ici et en alerte : marquez « Arrivée » quand le patient se présente."] },
  "/chevet": { title: "Chevet", intro: "Le téléphone ou la tablette du soignant au lit du patient.", steps: ["Scannez le bracelet : le dossier s'ouvre et l'identité est vérifiée 15 minutes.", "Les médicaments et soins du jour sont classés par heure : « Donné » / « Fait » en un geste, sinon un motif.", "En fin de poste, « Relève » fige la synthèse de l'unité ; l'équipe suivante la prend."] },
  "/admissions": { title: "Hospitalisations", intro: "Entrées, séjours et sorties.", steps: ["Admettez le patient dans une unité et un lit libre.", "Pendant le séjour : prescriptions, soins infirmiers, constantes.", "À la sortie : compte rendu, ordonnance de sortie et facture du séjour."] },
  "/pharmacie": { title: "Pharmacie", intro: "Stock, dispensation et commandes.", steps: ["Les ordonnances à délivrer arrivent automatiquement.", "La délivrance sort les lots dont la péremption est la plus proche.", "Les seuils d'alerte déclenchent les propositions de commande."] },
  "/labo": { title: "Laboratoire", intro: "Demandes, prélèvements, résultats et validation.", steps: ["Marquez le prélèvement, saisissez les résultats, puis faites valider par le biologiste.", "Les valeurs hors normes sont signalées ; un résultat critique alerte le prescripteur.", "Le contrôle qualité (Levey-Jennings, Westgard) se saisit dans « Qualité »."] },
  "/factures": { title: "Facturation", intro: "Factures, tiers payant et paiements.", steps: ["La facture se crée depuis la consultation, l'examen ou le séjour.", "Choisissez l'organisme payeur : la part patient se calcule seule.", "Encaissez en espèces, Wave ou Orange Money ; un reçu à code QR est imprimé."] },
  "/caisse": { title: "Caisse", intro: "Ouverture, encaissements et clôture de caisse.", steps: ["Ouvrez votre caisse avec le fond initial.", "Chaque encaissement est rattaché à votre session.", "À la clôture, comptez les espèces : l'écart éventuel est enregistré."] },
  "/salle-attente": { title: "Salle d'attente", intro: "Tickets de la borne et écran d'appel.", steps: ["Indiquez votre guichet puis « Appeler le suivant ».", "L'écran /ecran-appel affiche et annonce le numéro (jamais le nom)."] },
  "/telesante": { title: "Télésanté", intro: "Téléconsultations vidéo et demandes d'avis à distance.", steps: ["Planifiez depuis le dossier du patient : il reçoit son lien par SMS.", "Le médecin recueille le consentement, démarre la séance puis saisit la consultation.", "« Demander un avis » envoie un cas anonymisé à un spécialiste d'un établissement partenaire."] },
  "/references": { title: "Références", intro: "Patients adressés et contre-références.", steps: ["Rédigez la référence depuis le dossier ; si l'établissement utilise la plateforme, il la reçoit aussitôt.", "La contre-référence revient dans le dossier d'origine."] },
  "/qualite": { title: "Qualité", intro: "Événements indésirables, infections, satisfaction.", steps: ["Tout agent peut déclarer un événement, même anonymement.", "Le référent qualité analyse les causes et suit le plan d'actions."] },
  "/pilotage": { title: "Pilotage", intro: "Indicateurs du mois pour la direction.", steps: ["Comparez au mois précédent ; les points d'attention mènent aux détails.", "Le rapport mensuel se signe et s'imprime.", "« Vue nationale » : partage des indicateurs agrégés avec l'autorité sanitaire."] },
  "/parametres": { title: "Paramètres", intro: "Réglages de l'établissement (administrateur).", steps: ["Personnel : créez un compte par agent avec le bon rôle.", "Unités et lits, services, tarifs et organismes payeurs se règlent sans développeur.", "Sauvegardes et supervision : vérifiez qu'elles sont au vert chaque semaine."] },
  "/formation": { title: "Formation", intro: "Votre parcours de prise en main.", steps: ["Chaque étape se coche toute seule quand vous faites l'action dans l'application.", "Cliquez sur une étape pour aller à l'écran concerné.", "L'administrateur suit la progression de l'équipe."] },
};

export function helpFor(path: string): Help {
  let best = "/";
  for (const k of Object.keys(HELP)) if (k !== "/" && path.startsWith(k) && k.length > best.length) best = k;
  return HELP[best];
}

/** Étape d'un parcours : `auto` = [action, table] du journal d'audit qui la valide. */
export type Step = { key: string; label: string; href: string; auto?: [string, string] };

const S = {
  patient: { key: "patient", label: "Créer un dossier patient", href: "/patients/nouveau", auto: ["insert", "patients"] },
  rdv: { key: "rdv", label: "Consulter l'agenda des rendez-vous", href: "/rendez-vous" },
  facture: { key: "facture", label: "Établir une facture", href: "/factures", auto: ["insert", "invoices"] },
  paiement: { key: "paiement", label: "Encaisser un paiement", href: "/caisse", auto: ["insert", "payments"] },
  constantes: { key: "constantes", label: "Saisir des constantes", href: "/opd", auto: ["insert", "vitals"] },
  note: { key: "note", label: "Rédiger une consultation", href: "/opd", auto: ["insert", "opd_notes"] },
  diag: { key: "diag", label: "Coder un diagnostic CIM-10", href: "/opd", auto: ["insert", "diagnoses"] },
  rx: { key: "rx", label: "Rédiger une ordonnance", href: "/prescriptions", auto: ["insert", "prescriptions"] },
  soins: { key: "soins", label: "Tracer une administration de médicament", href: "/soins", auto: ["insert", "med_admins"] },
  transmission: { key: "transmission", label: "Écrire une transmission infirmière", href: "/soins", auto: ["insert", "nursing_notes"] },
  lot: { key: "lot", label: "Réceptionner un lot de médicaments", href: "/pharmacie", auto: ["insert", "stock_lots"] },
  delivrance: { key: "delivrance", label: "Délivrer une ordonnance", href: "/pharmacie", auto: ["update", "prescription_items"] },
  resultat: { key: "resultat", label: "Saisir des résultats d'analyses", href: "/labo", auto: ["insert", "lab_results"] },
  cq: { key: "cq", label: "Enregistrer un contrôle qualité", href: "/labo/qualite", auto: ["insert", "lab_qc_runs"] },
  imagerie: { key: "imagerie", label: "Valider un compte rendu d'imagerie", href: "/imagerie", auto: ["update", "imaging_orders"] },
  personnel: { key: "personnel", label: "Créer le compte d'un agent", href: "/parametres/personnel", auto: ["insert", "profiles"] },
  lits: { key: "lits", label: "Déclarer les unités et les lits", href: "/parametres/unites", auto: ["insert", "beds"] },
  sauvegarde: { key: "sauvegarde", label: "Vérifier une sauvegarde", href: "/parametres/sauvegardes", auto: ["insert", "backup_runs"] },
  incident: { key: "incident", label: "Déclarer un événement indésirable (exercice)", href: "/qualite", auto: ["insert", "incidents"] },
  pilotage: { key: "pilotage", label: "Lire le tableau de pilotage du mois", href: "/pilotage" },
  ecriture: { key: "ecriture", label: "Passer une écriture comptable", href: "/comptabilite", auto: ["insert", "journal_entries"] },
  agent: { key: "agent", label: "Créer un dossier agent", href: "/rh", auto: ["insert", "employees"] },
  achat: { key: "achat", label: "Émettre une demande d'achat", href: "/achats", auto: ["insert", "purchase_requests"] },
  ot: { key: "ot", label: "Ouvrir un ordre de travail", href: "/maintenance", auto: ["insert", "work_orders"] },
  aide: { key: "aide", label: "Ouvrir l'aide d'un écran (bouton « Aide »)", href: "/" },
  secretariat: { key: "secretariat", label: "Ouvrir le secrétariat de son service et traiter un compte rendu", href: "/secretariat" },
  archives: { key: "archives", label: "Enregistrer un versement et suivre un prêt de dossier", href: "/archives" },
  communication: { key: "communication", label: "Lire les notes de service et envoyer un message à un collègue", href: "/communication" },
} satisfies Record<string, Step>;

export const PATHS: Record<Role, Step[]> = {
  admin: [S.aide, S.personnel, S.lits, S.patient, S.facture, S.sauvegarde, S.pilotage, S.incident],
  medecin: [S.aide, S.patient, S.constantes, S.note, S.diag, S.rx, S.incident],
  infirmier: [S.aide, S.constantes, S.soins, S.transmission, S.incident],
  accueil: [S.aide, S.patient, S.rdv, S.facture, S.paiement, S.incident],
  caisse: [S.aide, S.facture, S.paiement, S.incident],
  pharmacie: [S.aide, S.lot, S.delivrance, S.incident],
  labo: [S.aide, S.resultat, S.cq, S.incident],
  imagerie: [S.aide, S.imagerie, S.incident],
  direction: [S.aide, S.pilotage, S.incident],
  comptable: [S.aide, S.ecriture, S.facture],
  rh: [S.aide, S.agent, S.incident],
  achats: [S.aide, S.achat, S.incident],
  technique: [S.aide, S.ot, S.incident],
  qualite: [S.aide, S.incident],
  secretariat: [S.aide, S.secretariat, S.patient, S.rdv, S.incident],
  communication: [S.aide, S.communication, S.incident],
  archives: [S.aide, S.archives, S.incident],
};

export function progress(steps: Step[], done: Set<string>) {
  const n = steps.filter((s) => done.has(s.key)).length;
  return { n, total: steps.length, pct: steps.length ? Math.round((100 * n) / steps.length) : 0 };
}
