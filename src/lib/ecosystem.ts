// Hôpital Ndamatou : pôles (signalétique), applications métier et parcours, pour la page d'accueil et /modules.

export const HOSPITAL = { name: "Hôpital Ndamatou", tagline: "Établissement de démonstration de la plateforme Gravity Santé" };

/** Pôles : une couleur et une lettre par pôle, comme sur les panneaux d'orientation. */
export const POLES = [
  { key: "urgences", letter: "U", name: "Urgences et soins critiques", color: "#D3362B", where: "Rez-de-chaussée, entrée Est", services: ["Urgences adultes", "Urgences pédiatriques", "Réanimation polyvalente", "Soins intensifs de cardiologie", "Anesthésie-réanimation"] },
  { key: "medecine", letter: "M", name: "Médecine", color: "#1F6FB2", where: "Bâtiment A", services: ["Consultations de médecine générale", "Médecine interne", "Cardiologie", "Pneumologie et phtisiologie", "Gastro-entérologie et hépatologie", "Néphrologie et hémodialyse", "Neurologie", "Endocrinologie et diabétologie", "Maladies infectieuses et tropicales", "Dermatologie", "Rhumatologie", "Hématologie clinique", "Oncologie médicale", "Radiothérapie", "Psychiatrie et santé mentale", "Gériatrie", "Médecine physique et réadaptation"] },
  { key: "chirurgie", letter: "C", name: "Chirurgie", color: "#16855A", where: "Bâtiment B", services: ["Chirurgie générale et digestive", "Orthopédie et traumatologie", "Neurochirurgie", "Urologie et andrologie", "Chirurgie thoracique et cardio-vasculaire", "Chirurgie pédiatrique", "Chirurgie plastique et brûlés", "ORL et chirurgie cervico-faciale", "Ophtalmologie", "Stomatologie et maxillo-facial", "Odontologie", "Bloc opératoire central"] },
  { key: "mere", letter: "F", name: "Mère et enfant", color: "#C2407D", where: "Bâtiment C", services: ["Gynécologie-obstétrique et maternité", "Néonatologie", "Pédiatrie", "Santé de la mère et de l'enfant (CPN, vaccination, PF)"] },
  { key: "plateau", letter: "T", name: "Plateau technique", color: "#D69410", where: "Rez-de-chaussée, aile Ouest", services: ["Laboratoire de biologie médicale", "Anatomie pathologique", "Banque de sang", "Imagerie médicale", "Explorations fonctionnelles et endoscopies", "Pharmacie hospitalière", "Stérilisation centrale"] },
  { key: "publique", letter: "P", name: "Santé publique", color: "#0F8A8A", where: "Pavillon D", services: ["Dépistage VIH, tuberculose et hépatites", "Médecine du travail", "Hygiène hospitalière", "Service social"] },
  { key: "soutien", letter: "S", name: "Soutien et logistique", color: "#66727D", where: "Sous-sol et cour de service", services: ["Morgue", "Ambulances", "Services techniques et biomédical", "Restauration", "Blanchisserie", "Informatique médicale"] },
  { key: "admin", letter: "A", name: "Administration", color: "#5A4AA6", where: "Bâtiment principal, 1er étage", services: ["Direction générale", "Finances et comptabilité", "Accueil, admissions et facturation", "Ressources humaines", "Qualité et gestion des risques"] },
] as const;

export type Pole = (typeof POLES)[number];
export const poleOf = (key: string) => POLES.find((p) => p.key === key)!;

/** Les étapes du parcours patient, dans l'ordre. */
export const JOURNEY = [
  { title: "Je prends rendez-vous", text: "En ligne, par USSD depuis un téléphone simple, ou au guichet. Un SMS ou un message WhatsApp me le rappelle la veille." },
  { title: "Je suis accueilli", text: "Mon dossier unique me suit partout. Je reçois un ticket à la borne et je vois mon numéro s'afficher en salle d'attente." },
  { title: "Je suis examiné", text: "Le médecin voit mes allergies et mes traitements, prescrit en toute sécurité et me remet une ordonnance vérifiable par QR." },
  { title: "Je fais mes examens", text: "Analyses et imagerie sont demandées en un clic ; les résultats arrivent dans mon dossier et sur mon portail." },
  { title: "Je suis hospitalisé", text: "Mon bracelet est scanné avant chaque soin. L'équipe suit mes constantes et se transmet les informations à chaque relève." },
  { title: "Je rentre chez moi", text: "Je paie par Wave, Orange Money ou en espèces ; la part de la CSU ou de mon assurance est déduite automatiquement." },
  { title: "Je suis suivi chez moi", text: "Un agent de santé communautaire peut passer me voir, même sans réseau, et me réoriente vers l'hôpital si besoin." },
];

export type Module = { code: string; pole: string; title: string; subtitle: string; text: string; href: string; parts: [string, string][] };

/** Les 12 applications métier de l'hôpital. */
export const MODULES: Module[] = [
  { code: "M1", pole: "admin", title: "Accueil et identité", subtitle: "Dossier unique du patient", href: "/patients",
    text: "Création du dossier avec numéro unique et NIN, lecture de la carte CEDEAO, détection des doublons, bracelet, rendez-vous et file d'attente.",
    parts: [["/patients", "Patients"], ["/rendez-vous", "Rendez-vous"], ["/salle-attente", "Salle d'attente"], ["/borne", "Borne"]] },
  { code: "M2", pole: "medecine", title: "Consultations et dossier médical", subtitle: "Le dossier du soignant", href: "/opd",
    text: "Constantes, examen, diagnostic codé CIM, ordonnance sécurisée, comptes rendus signés, courbes, vaccination, certificats.",
    parts: [["/opd", "Consultations"], ["/comptes-rendus", "Comptes rendus"], ["/messagerie", "Messagerie patients"], ["/references", "Références"], ["/telesante", "Télésanté"], ["/assistant", "Assistant clinique"]] },
  { code: "M3", pole: "urgences", title: "Urgences", subtitle: "Tri, délais et plan blanc", href: "/urgences",
    text: "Régulation des appels et ambulances géolocalisées, tri N1 à N5 avec délais cibles, scores de gravité, tableau mural, plan blanc.",
    parts: [["/urgences", "Urgences"], ["/urgences/tableau", "Tableau mural"], ["/samu", "SAMU et ambulances"], ["/urgences/plan-blanc", "Plan blanc"]] },
  { code: "M4", pole: "medecine", title: "Hospitalisation et soins", subtitle: "Lits, soins et chevet", href: "/admissions",
    text: "Admissions, tableau des lits, plan de soins, administration des médicaments par scan, score de dégradation, application Chevet et relève.",
    parts: [["/admissions", "Hospitalisations"], ["/lits", "Lits"], ["/soins", "Soins infirmiers"], ["/chevet", "Chevet (mobile)"]] },
  { code: "M5", pole: "mere", title: "Mère et enfant", subtitle: "De la grossesse aux 5 ans", href: "/maternite",
    text: "Huit contacts prénatals OMS, accouchement, nouveau-né, planification familiale, PCIME et carnet de vaccination.",
    parts: [["/maternite", "Maternité"], ["/maternite/planification", "Planification familiale"], ["/maternite/pcime", "PCIME"]] },
  { code: "M6", pole: "plateau", title: "Plateau technique", subtitle: "Laboratoire, imagerie, bloc", href: "/labo",
    text: "Analyses avec automates et contrôle qualité, imagerie reliée au PACS, bloc opératoire et anesthésie, banque de sang, hémodialyse.",
    parts: [["/labo", "Laboratoire"], ["/imagerie", "Imagerie"], ["/bloc", "Bloc opératoire"], ["/banque-de-sang", "Banque de sang"], ["/dialyse", "Hémodialyse"]] },
  { code: "M7", pole: "plateau", title: "Pharmacie", subtitle: "Du stock au patient", href: "/pharmacie",
    text: "Catalogue national, stock par lot et péremption, délivrance nominative, lecture GS1 contre les faux médicaments, vente au comptoir, pharmacovigilance.",
    parts: [["/pharmacie", "Stock et délivrance"], ["/pharmacie/comptoir", "Comptoir"], ["/pharmacie/gs1", "Traçabilité GS1"], ["/pharmacie/vigilance", "Pharmacovigilance"]] },
  { code: "M8", pole: "admin", title: "Facturation et caisse", subtitle: "Payer simplement", href: "/caisse",
    text: "Factures, devis et cautions, encaissement en espèces, Wave, Orange Money ou carte, reçu avec QR, CSU, assurances et gratuités.",
    parts: [["/factures", "Facturation"], ["/caisse", "Caisse"], ["/tiers-payant", "Tiers payant"], ["/devis", "Devis"]] },
  { code: "M9", pole: "soutien", title: "Gestion de l'hôpital", subtitle: "Comptes, achats, équipe, équipements", href: "/comptabilite",
    text: "Comptabilité SYSCOHADA, budget et trésorerie, achats, ressources humaines et paie, maintenance des équipements biomédicaux.",
    parts: [["/comptabilite", "Comptabilité"], ["/achats", "Achats"], ["/rh", "Ressources humaines"], ["/maintenance", "Maintenance"], ["/sterilisation", "Stérilisation"], ["/restauration", "Restauration"], ["/hygiene", "Hygiène des locaux"]] },
  { code: "M10", pole: "publique", title: "Santé publique et qualité", subtitle: "Prévenir, déclarer, améliorer", href: "/programmes",
    text: "Programmes paludisme, tuberculose, VIH, diabète et HTA, maladies à déclaration obligatoire, perdus de vue, événements indésirables, décès.",
    parts: [["/programmes", "Programmes"], ["/surveillance", "Surveillance"], ["/suivi-communautaire", "Perdus de vue"], ["/qualite", "Qualité"]] },
  { code: "M11", pole: "admin", title: "Pilotage", subtitle: "Décider avec des chiffres à jour", href: "/pilotage",
    text: "Tableau de bord de la direction, prévisions d'affluence, de ruptures et d'épidémies, rapport DHIS2, indicateurs CSU, vue nationale.",
    parts: [["/pilotage", "Pilotage"], ["/previsions", "Prévisions"], ["/rapports", "Rapports"], ["/pilotage/national", "Vue nationale"], ["/editions", "Éditions"]] },
  { code: "M12", pole: "soutien", title: "Académie Ndamatou", subtitle: "Se former sur place", href: "/formation",
    text: "Formations obligatoires par métier, sessions et attestations vérifiables, suivi des recyclages, aide sur chaque écran.",
    parts: [["/formation-continue", "Formation continue"], ["/formation", "Formation à l'outil"]] },
];

/** Santé connectée : ce qui sort des murs de l'hôpital. */
export const CONNECTED = [
  { title: "Application « Ma santé »", text: "L'espace patient s'installe sur le téléphone : résultats, rendez-vous, carnet de santé, paiement et messages à l'équipe.", href: "/portail" },
  { title: "Application des agents communautaires", text: "Visites à domicile sans réseau, conduite à tenir de l'OMS, références vers l'hôpital.", href: "/asc" },
  { title: "Téléconsultation et télé-expertise", text: "Consultation vidéo sans application à installer, avis d'un spécialiste à distance.", href: "/telesante" },
  { title: "Chevet", text: "Le téléphone du soignant au lit du patient : bracelet, doses, constantes, relève.", href: "/chevet" },
  { title: "Paiement mobile", text: "Wave et Orange Money confirmés automatiquement, lien de paiement par SMS.", href: "/caisse" },
  { title: "Échanges nationaux", text: "Données au format FHIR, rapport DHIS2, droits CSU et registre national des patients.", href: "/parametres/interoperabilite" },
  { title: "Dossier partagé OpenHIM", text: "Avec l'accord du patient, identité, consultations et séjours partagés avec le dossier national.", href: "/parametres/openhim" },
];

/** Prochaines étapes de la feuille de route. */
export const NEXT = [
  { title: "Dictée vocale", text: "Dictée des observations en français et en wolof." },
  { title: "Assistant en wolof", text: "Orientation et rappels par un assistant qui parle wolof." },
  { title: "Lecture des radiographies", text: "Aide à la lecture des clichés thoraciques, relue par le radiologue." },
  { title: "Recherche en langage courant", text: "Retrouver un patient ou un résultat en posant la question simplement." },
];

/** Panorama des parcours, classés par ce que chacun a à faire. */
export const PATHS: { verb: string; pole: string; items: [string, string, string][] }[] = [
  { verb: "Accueillir", pole: "admin", items: [
    ["Créer le dossier d'un nouveau patient", "/patients/nouveau", "Accueil"], ["Fusionner deux dossiers en double", "/patients/doublons", "Accueil"],
    ["Donner un rendez-vous", "/rendez-vous", "Accueil"], ["Envoyer les rappels de la veille", "/rendez-vous/rappels", "Accueil"],
    ["Appeler le patient suivant", "/salle-attente", "Accueil, médecins"], ["Préparer une hospitalisation programmée", "/admissions/pre-admissions", "Accueil"] ] },
  { verb: "Soigner", pole: "medecine", items: [
    ["Mener une consultation", "/opd", "Médecins"], ["Prescrire un traitement", "/prescriptions/nouvelle", "Médecins"],
    ["Rédiger et signer un compte rendu", "/comptes-rendus/nouveau", "Médecins"], ["Demander l'avis d'un spécialiste", "/telesante/expertise/nouvelle", "Médecins"],
    ["Organiser une téléconsultation", "/telesante/nouvelle", "Médecins, accueil"], ["Répondre aux messages des patients", "/messagerie", "Soignants, accueil"], ["Orienter vers un autre établissement", "/references/nouvelle", "Médecins"] ] },
  { verb: "Prendre en charge une urgence", pole: "urgences", items: [
    ["Réguler un appel d'urgence", "/samu/appel/nouveau", "Médecins, infirmiers, permanenciers"], ["Suivre les ambulances", "/samu", "Régulation"],
    ["Trier un patient à l'arrivée", "/urgences", "Infirmiers"], ["Suivre les délais en temps réel", "/urgences/tableau", "Équipe des urgences"],
    ["Déclencher le plan blanc", "/urgences/plan-blanc", "Direction, médecins"], ["Analyser les passages", "/urgences/statistiques", "Direction"] ] },
  { verb: "Hospitaliser", pole: "medecine", items: [
    ["Admettre un patient dans un lit", "/admissions/nouvelle", "Accueil, infirmiers"], ["Demander un lit", "/lits/demande", "Infirmiers"],
    ["Donner les médicaments au lit", "/chevet", "Infirmiers"], ["Transmettre la relève", "/chevet/releve", "Infirmiers"],
    ["Repérer les patients qui se dégradent", "/soins", "Infirmiers, médecins"] ] },
  { verb: "Suivre la mère et l'enfant", pole: "mere", items: [
    ["Suivre une grossesse", "/maternite", "Sages-femmes"], ["Proposer une méthode de planification familiale", "/maternite/planification", "Sages-femmes"],
    ["Évaluer un enfant malade (PCIME)", "/maternite/pcime", "Infirmiers"] ] },
  { verb: "Diagnostiquer", pole: "plateau", items: [
    ["Enregistrer et valider des analyses", "/labo", "Laboratoire"], ["Contrôler la qualité des automates", "/labo/qualite", "Laboratoire"],
    ["Réaliser un examen d'imagerie", "/imagerie", "Imagerie"], ["Relier l'imagerie au PACS", "/imagerie/pacs", "Imagerie"],
    ["Programmer une intervention", "/bloc", "Chirurgiens"], ["Délivrer du sang pour une transfusion", "/banque-de-sang", "Laboratoire, médecins"],
    ["Planifier les séances de dialyse", "/dialyse", "Infirmiers"] ] },
  { verb: "Délivrer les médicaments", pole: "plateau", items: [
    ["Délivrer une ordonnance", "/pharmacie", "Pharmacie"], ["Vendre au comptoir", "/pharmacie/comptoir", "Pharmacie"],
    ["Faire l'inventaire", "/pharmacie/inventaire", "Pharmacie"], ["Déclarer un effet indésirable", "/pharmacie/vigilance/nouvelle", "Soignants"] ] },
  { verb: "Encaisser", pole: "admin", items: [
    ["Établir une facture", "/factures/nouvelle", "Accueil, caisse"], ["Remettre un devis", "/devis/nouveau", "Accueil, caisse"],
    ["Encaisser et clôturer la caisse", "/caisse", "Caisse"], ["Vérifier les droits CSU", "/tiers-payant/verifications", "Accueil, caisse"],
    ["Envoyer un bordereau à un organisme", "/tiers-payant", "Caisse, comptable"] ] },
  { verb: "Prévenir et améliorer", pole: "publique", items: [
    ["Suivre un patient dans un programme", "/programmes", "Soignants"], ["Déclarer une maladie à déclaration obligatoire", "/surveillance/declarer", "Médecins"],
    ["Relancer les perdus de vue", "/suivi-communautaire", "Soignants"], ["Confier une visite à un agent communautaire", "/suivi-communautaire/agents", "Infirmiers"],
    ["Déclarer un événement indésirable", "/qualite/declarer", "Tout le personnel"] ] },
  { verb: "Gérer l'hôpital", pole: "soutien", items: [
    ["Passer une commande", "/achats/commandes/nouvelle", "Achats"], ["Préparer la paie du mois", "/rh/paie", "Ressources humaines"],
    ["Valider des congés", "/rh/conges", "Ressources humaines"], ["Signaler une panne", "/maintenance/signaler", "Tout le personnel"],
    ["Suivre le budget", "/comptabilite/budget", "Comptables"], ["Relancer les impayés", "/comptabilite/recouvrement", "Comptables"] ] },
  { verb: "Piloter", pole: "admin", items: [
    ["Lire le tableau de bord", "/pilotage", "Direction"], ["Signer le rapport mensuel", "/pilotage/rapport", "Direction"],
    ["Produire le rapport DHIS2", "/rapports", "Direction"], ["Comparer avec les autres établissements", "/pilotage/national", "Autorités sanitaires"] ] },
];
export const PATH_COUNT = PATHS.reduce((n, g) => n + g.items.length, 0);
