import { dateFr } from "./format";

export const DOC_KIND: Record<string, string> = {
  certificat_medical: "Certificat médical",
  arret_travail: "Arrêt de travail",
  certificat_aptitude: "Certificat d'aptitude",
  certificat_grossesse: "Certificat de grossesse",
  certificat_vaccination: "Certificat de vaccination",
  courrier: "Courrier à un confrère",
  compte_rendu: "Compte rendu",
  certificat_lesions: "Certificat de constatation de lésions (ITT)",
  attestation_hospitalisation: "Attestation d'hospitalisation",
  attestation_presence: "Attestation de présence",
};
/** Documents qui portent une période (début, fin). */
export const DOC_WITH_DATES: Record<string, [string, string]> = {
  arret_travail: ["Du", "Au (inclus)"], certificat_lesions: ["ITT du", "au (inclus)"], attestation_hospitalisation: ["Entrée le", "Sortie le"],
};

type P = { first_name: string; last_name: string; sex: string | null; birth_date: string | null };
const civ = (p: P) => (p.sex === "F" ? "Mme" : "M.");
const ne = (p: P) => (p.sex === "F" ? "née" : "né");
const who = (p: P) => `${civ(p)} ${p.first_name} ${p.last_name}${p.birth_date ? `, ${ne(p)} le ${dateFr(p.birth_date)}` : ""}`;

/** Texte de départ de chaque modèle, à compléter par le médecin. */
export function template(kind: string, p: P, doctor: string, extra: { vaccines?: string[] } = {}) {
  const today = dateFr(new Date().toISOString());
  switch (kind) {
    case "certificat_medical":
      return `Je soussigné(e), ${doctor}, certifie avoir examiné ce jour ${who(p)}.\n\nConstatations : \n\nCertificat établi à la demande de l'intéressé(e) et remis en main propre pour servir et valoir ce que de droit.`;
    case "arret_travail":
      return `Je soussigné(e), ${doctor}, certifie que l'état de santé de ${who(p)}, nécessite un arrêt de travail pour la période indiquée ci-dessous, sauf complication.\n\nSorties : autorisées de 10 h à 12 h et de 16 h à 18 h.`;
    case "certificat_aptitude":
      return `Je soussigné(e), ${doctor}, certifie avoir examiné ce jour ${who(p)}, et n'avoir constaté aucune contre-indication cliniquement décelable à la pratique de : \n\nCertificat valable un an à compter du ${today}.`;
    case "certificat_grossesse":
      return `Je soussigné(e), ${doctor}, certifie que ${who(p)}, est enceinte de ___ semaines d'aménorrhée à la date du ${today}.\n\nDate prévue de l'accouchement : `;
    case "certificat_vaccination":
      return `Je soussigné(e), ${doctor}, certifie que ${who(p)}, a reçu les vaccinations suivantes, inscrites au carnet de l'établissement :\n\n${(extra.vaccines ?? []).join("\n") || "(aucune vaccination enregistrée)"}`;
    case "courrier":
      return `Cher(e) confrère,\n\nJe vous adresse ${who(p)}, pour : \n\nAntécédents : \nTraitement en cours : \n\nJe vous remercie de votre avis et vous prie de croire, cher(e) confrère, à l'assurance de mes sentiments les meilleurs.`;
    case "certificat_lesions":
      return `Je soussigné(e), ${doctor}, certifie avoir examiné ce jour ${who(p)}, qui déclare avoir été victime de : \n\nDoléances : \n\nÀ l'examen, je constate : \n\nCes lésions entraînent, sauf complication, une incapacité totale de travail (ITT) pour la période indiquée ci-dessous.\n\nCertificat établi à la demande de l'intéressé(e) et remis en main propre pour servir et valoir ce que de droit.`;
    case "attestation_hospitalisation":
      return `Je soussigné(e), ${doctor}, atteste que ${who(p)}, a été hospitalisé(e) dans notre établissement pendant la période indiquée ci-dessous.\n\nAttestation délivrée à la demande de l'intéressé(e) pour servir et valoir ce que de droit.`;
    case "attestation_presence":
      return `Je soussigné(e), ${doctor}, atteste que ${who(p)}, s'est présenté(e) en consultation dans notre établissement le ${today}, de ___ h ___ à ___ h ___.\n\nAttestation délivrée pour servir et valoir ce que de droit.`;
    default:
      return `Patient : ${who(p)}\n\nIndication : \n\nRésultats : \n\nConclusion : `;
  }
}
