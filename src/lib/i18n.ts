// Langues de l'interface : français (par défaut), anglais, wolof.
// Le wolof couvre les écrans destinés aux patients (borne, écran d'appel, portail, téléconsultation,
// questionnaire de satisfaction). Les écrans du personnel existent en français et en anglais ; en
// wolof, ils restent en français. Traductions wolof proposées : à faire valider par un locuteur.

export type Lang = "fr" | "en" | "wo";
export const LANGS: { code: Lang; label: string }[] = [{ code: "fr", label: "Français" }, { code: "wo", label: "Wolof" }, { code: "en", label: "English" }];
export const LANG_COOKIE = "lang";
export const isLang = (v: unknown): v is Lang => v === "fr" || v === "en" || v === "wo";

type Entry = { fr: string; en: string; wo?: string };
const D = {
  // ---- borne et écran d'appel
  "borne.bienvenue": { fr: "Bienvenue. Touchez le service où vous allez.", en: "Welcome. Touch the department you are going to.", wo: "Dalal ak jàmm. Bësal ci bérab bi nga jëm." },
  "borne.accueil": { fr: "Accueil, inscription, caisse", en: "Reception, registration, cashier", wo: "Akkeyu, bindu, kees" },
  "borne.prochain": { fr: "Vous êtes le prochain.", en: "You are next.", wo: "Yaw lañuy woo ci kanam." },
  "borne.avant": { fr: "{n} personne(s) avant vous.", en: "{n} person(s) ahead of you.", wo: "{n} nit ñoo la jiitu." },
  "borne.ecran": { fr: "Surveillez l'écran : votre numéro y sera appelé.", en: "Watch the screen: your number will be called there.", wo: "Xoolal ekraŋ bi : dinañu fa woo sa nimero." },
  "ecran.attente": { fr: "En attente : {a} à l'accueil · {c} en consultation", en: "Waiting: {a} at reception · {c} for consultation", wo: "Ñiy xaar : {a} ci akkeyu · {c} ci doktoor" },
  "ecran.ticket": { fr: "Ticket", en: "Ticket", wo: "Tike" },
  "ecran.patient": { fr: "Patient n°", en: "Patient no.", wo: "Nimero" },
  "ecran.vide": { fr: "Bienvenue. Les numéros appelés s'afficheront ici.", en: "Welcome. Called numbers will be shown here.", wo: "Dalal ak jàmm. Nimero yi ñuy woo dañuy feeñ fii." },
  "ecran.annonce.ticket": { fr: "Ticket {n}, {d}", en: "Ticket {n}, {d}", wo: "Tike {n}, {d}" },
  "ecran.annonce.patient": { fr: "Numéro {n}, {d}", en: "Number {n}, {d}", wo: "Nimero {n}, {d}" },
  // ---- portail patient
  "portail.titre": { fr: "Mon dossier", en: "My health record", wo: "Sama kayitu wér-gi-yaram" },
  "portail.sous_titre": { fr: "Résultats d'analyses, ordonnances, factures et rendez-vous.", en: "Test results, prescriptions, invoices and appointments.", wo: "Résultaa yi, ordonaas yi, faktiir yi ak rendez-vous yi." },
  "portail.dossier": { fr: "Numéro de dossier", en: "File number", wo: "Nimeroo kayit" },
  "portail.code": { fr: "Code d'accès", en: "Access code", wo: "Kood bi" },
  "portail.connexion": { fr: "Se connecter", en: "Sign in", wo: "Dugg" },
  "portail.deconnexion": { fr: "Se déconnecter", en: "Sign out", wo: "Génn" },
  "portail.aide_code": { fr: "Le code d'accès vous est remis par l'accueil de l'établissement. Ne le communiquez à personne. En cas de perte, demandez un nouveau code : l'ancien cesse aussitôt de fonctionner.", en: "Your access code is given by the facility's reception. Do not share it. If you lose it, ask for a new one: the old one stops working at once.", wo: "Akkeyu bi mooy jox kood bi. Bul ko wax kenn. Bu réeree, laajal beneen : bu jëkk bi du dox ba pare." },
  "portail.err.identifiants": { fr: "Numéro de dossier ou code d'accès incorrect.", en: "Incorrect file number or access code.", wo: "Nimeroo kayit bi walla kood bi baaxul." },
  "portail.err.bloque": { fr: "Trop de tentatives : réessayez dans 15 minutes.", en: "Too many attempts: try again in 15 minutes.", wo: "Jéem nga lu bari : jéemaatal ci 15 simili." },
  "portail.err.session": { fr: "Votre session a expiré. Reconnectez-vous.", en: "Your session has expired. Please sign in again.", wo: "Sa waxtu jeex na. Duggaatal." },
  "portail.deconnecte": { fr: "Vous êtes déconnecté(e).", en: "You are signed out.", wo: "Génn nga." },
  "portail.tab.accueil": { fr: "Accueil", en: "Home", wo: "Ndalal" },
  "portail.tab.resultats": { fr: "Résultats", en: "Results", wo: "Résultaa yi" },
  "portail.tab.ordonnances": { fr: "Ordonnances", en: "Prescriptions", wo: "Ordonaas yi" },
  "portail.tab.factures": { fr: "Factures", en: "Invoices", wo: "Faktiir yi" },
  "portail.tab.rdv": { fr: "Rendez-vous", en: "Appointments", wo: "Rendez-vous yi" },
  "portail.tab.messages": { fr: "Messages", en: "Messages", wo: "Bataaxal yi" },
  "portail.nb_resultats": { fr: "résultat(s) disponible(s)", en: "result(s) available", wo: "résultaa yu jot" },
  "portail.nb_ordonnances": { fr: "ordonnance(s)", en: "prescription(s)", wo: "ordonaas" },
  "portail.reste": { fr: "reste à payer", en: "balance due", wo: "li des ngir fey" },
  "portail.nb_rdv": { fr: "rendez-vous à venir", en: "upcoming appointment(s)", wo: "rendez-vous yu ñëwagul" },
  "portail.allergies": { fr: "Allergies enregistrées : {a}", en: "Recorded allergies: {a}", wo: "Allergi yi ñu bind : {a}" },
  "portail.payer": { fr: "Payer par {p}", en: "Pay with {p}", wo: "Fey ak {p}" },
  "portail.reglee": { fr: "Réglée", en: "Paid", wo: "Fey nañu ko" },
  "portail.caisse": { fr: "À régler à la caisse", en: "To be paid at the cashier", wo: "Fey ko ci kees bi" },
  "portail.aucun": { fr: "Rien pour le moment.", en: "Nothing for now.", wo: "Dara amul fi léegi." },
  "portail.session": { fr: "Session fermée automatiquement après 30 minutes sans activité.", en: "Session closes automatically after 30 minutes of inactivity.", wo: "Bu 30 simili jàllee te doo dara, dinañu la génne." },
  // ---- téléconsultation (patient)
  "visio.titre": { fr: "Téléconsultation", en: "Video consultation", wo: "Seetu doktoor ci wideyo" },
  "visio.bonjour": { fr: "Bonjour {p}. Téléconsultation avec {m}, {h}.", en: "Hello {p}. Video consultation with {m}, {h}.", wo: "Nanga def {p}. Seetu ak {m}, {h}." },
  "visio.fermee": { fr: "La salle ouvre 15 minutes avant l'heure prévue. Revenez sur ce lien à ce moment-là, dans un endroit calme, avec un téléphone chargé et une bonne connexion.", en: "The room opens 15 minutes before the scheduled time. Come back to this link then, from a quiet place, with a charged phone and a good connection.", wo: "Néeg bi dina ubbiku 15 simili balaa waxtu wi. Dellusil ci lien bii ci jamono jooju, ci bérab bu dal, ak telefon bu sarse te am connexion bu baax." },
  "visio.camera": { fr: "Autorisez la caméra et le micro quand votre téléphone le demande. Le médecin vous rejoint à l'heure prévue.", en: "Allow the camera and microphone when your phone asks. The doctor will join at the scheduled time.", wo: "Nangul kamera ak mikro bi bu sa telefon laajee. Doktoor bi dina ñëw ci waxtu wi." },
  "visio.annulee": { fr: "Cette téléconsultation a été annulée. Contactez l'établissement.", en: "This video consultation was cancelled. Please contact the facility.", wo: "Seetu bii dañu ko neenal. Woowal opitaal bi." },
  "visio.terminee": { fr: "Cette téléconsultation est terminée. Merci.", en: "This video consultation is over. Thank you.", wo: "Seetu bi jeex na. Jërëjëf." },
  "visio.prive": { fr: "La séance n'est pas enregistrée. Ne partagez pas ce lien.", en: "The session is not recorded. Do not share this link.", wo: "Duñu denc seetu bi. Bul jox kenn lien bii." },
  "commun.invalide": { fr: "Ce lien n'est pas valide.", en: "This link is not valid.", wo: "Lien bii baaxul." },
  // ---- questionnaire de satisfaction
  "avis.visite": { fr: "Votre visite du {d}", en: "Your visit on {d}", wo: "Sa ñëw ci {d}" },
  "avis.merci": { fr: "Merci pour votre réponse ! Elle est lue par l'équipe de l'établissement.", en: "Thank you for your answer! The facility's team reads it.", wo: "Jërëjëf ci sa tontu ! Liggéeykat yi dinañu ko jàng." },
  "avis.expire": { fr: "Ce questionnaire a expiré.", en: "This questionnaire has expired.", wo: "Laaj yii jeex nañu." },
  "avis.q.score": { fr: "Dans l'ensemble, êtes-vous satisfait(e) de votre visite ?", en: "Overall, are you satisfied with your visit?", wo: "Ci lépp, ndax sa ñëw neex na la ?" },
  "avis.q.welcome": { fr: "L'accueil", en: "The welcome", wo: "Teeru gi" },
  "avis.q.waiting": { fr: "Le temps d'attente", en: "The waiting time", wo: "Diiru xaar bi" },
  "avis.f1": { fr: "Très mécontent", en: "Very unhappy", wo: "Neexul dara" },
  "avis.f2": { fr: "Mécontent", en: "Unhappy", wo: "Neexul" },
  "avis.f3": { fr: "Moyen", en: "Average", wo: "Ni mu ame" },
  "avis.f4": { fr: "Satisfait", en: "Satisfied", wo: "Neex na" },
  "avis.f5": { fr: "Très satisfait", en: "Very satisfied", wo: "Neex na lool" },
  "avis.recommande": { fr: "Recommanderiez-vous l'établissement à un proche ?", en: "Would you recommend the facility to a relative?", wo: "Ndax dinga ko digal sa mbokk ?" },
  "avis.oui": { fr: "Oui", en: "Yes", wo: "Waaw" },
  "avis.non": { fr: "Non", en: "No", wo: "Déedéet" },
  "avis.commentaire": { fr: "Un commentaire ? (facultatif)", en: "Any comment? (optional)", wo: "Am nga lu nga bëgg wax ? (du warugar)" },
  "avis.prive": { fr: "Ne donnez pas d'information médicale ici. Pour une réclamation, adressez-vous au service d'accueil.", en: "Do not give medical information here. For a complaint, contact reception.", wo: "Bul bind fii say xibaar ci sa wér-gi-yaram. Su la dara metti, demal ci akkeyu bi." },
  "avis.envoyer": { fr: "Envoyer mon avis", en: "Send my feedback", wo: "Yónnee sama xalaat" },
  // ---- interface du personnel (français / anglais)
  "app.alertes": { fr: "Alertes", en: "Alerts" },
  "app.critique": { fr: "⚠ Résultat critique", en: "⚠ Critical result" },
  "app.compte": { fr: "Mon compte et double authentification", en: "My account and two-factor authentication" },
  "app.deconnexion": { fr: "Se déconnecter", en: "Sign out" },
  "app.menu": { fr: "Menu", en: "Menu" },
  "app.langue": { fr: "Langue", en: "Language" },
  "app.aide": { fr: "? Aide", en: "? Help" },
  "app.fermer": { fr: "Fermer", en: "Close" },
  "app.parcours": { fr: "Mon parcours de formation", en: "My training path" },
} satisfies Record<string, Entry>;

export type MsgKey = keyof typeof D;

export function t(lang: Lang, key: MsgKey, vars?: Record<string, string | number>) {
  const e = D[key] as Entry;
  let s = (lang === "wo" ? e.wo ?? e.fr : lang === "en" ? e.en : e.fr);
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
  return s;
}
/** Traducteur lié à une langue. */
export const translator = (lang: Lang) => (key: MsgKey, vars?: Record<string, string | number>) => t(lang, key, vars);

/** Menu du personnel en anglais (le wolof reste en français pour les écrans métier). */
export const NAV_EN: Record<string, string> = {
  "/": "Dashboard", "/tableaux-de-bord": "Management dashboards", "/support": "Support", "/secretariat": "Department secretariat", "/pilotage": "Management", "/patients": "Patients", "/services": "Departments", "/urgences": "Emergency",
  "/rendez-vous": "Appointments", "/opd": "Consultations", "/salle-attente": "Waiting room", "/comptes-rendus": "Reports",
  "/programmes": "Health programmes", "/suivi-communautaire": "Lost to follow-up", "/deces": "Deaths and mortuary",
  "/soins": "Nursing care", "/messagerie": "Patient messages", "/samu": "EMS and ambulances", "/sterilisation": "Sterilisation", "/restauration": "Catering", "/hygiene": "Cleaning and hygiene", "/formation-continue": "Continuing education", "/previsions": "Forecasts", "/assistant": "Clinical assistant", "/recherche": "Plain-language search", "/garde": "Who is on duty?", "/modules": "Hospital modules", "/chevet": "Bedside (mobile)", "/maternite": "Mother and child", "/banque-de-sang": "Blood bank", "/dialyse": "Haemodialysis", "/bloc": "Operating theatre", "/admissions": "Inpatients",
  "/lits": "Beds", "/pharmacie": "Pharmacy", "/labo": "Laboratory", "/imagerie": "Imaging", "/factures": "Billing",
  "/devis": "Quotes", "/caisse": "Cash desk", "/tiers-payant": "Third-party payers", "/qualite": "Quality",
  "/references": "Referrals", "/telesante": "Telehealth", "/surveillance": "Surveillance", "/achats": "Purchasing", "/logistique": "Central store", "/communication": "Communication", "/archives": "Archives", "/validations": "Approvals", "/process": "Processes and procedures",
  "/rh": "Human resources", "/comptabilite": "Accounting", "/maintenance": "Maintenance", "/mon-espace": "My space",
  "/formation": "Training", "/editions": "Printables", "/rapports": "Reports and exports", "/ergonomie": "Usability measurement", "/securite": "Security", "/parametres": "Settings",
};
export const dateLocale = (lang: Lang) => (lang === "en" ? "en-GB" : "fr-FR");
