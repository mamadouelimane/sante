// Contrôle des factures avant envoi à l'organisme : libellé, gravité et correction de chaque anomalie.
export const CLAIM_ISSUE: Record<string, { label: string; fix: string; blocking: boolean }> = {
  droits_expires: { label: "Droits expirés à la date des soins", fix: "Vérifier les droits ou facturer le patient", blocking: true },
  organisme_change: { label: "Le patient n'est plus rattaché à cet organisme", fix: "Corriger l'organisme de la facture", blocking: true },
  sans_numero: { label: "N° d'adhérent manquant", fix: "Compléter la fiche du patient", blocking: true },
  doublon: { label: "Doublon probable (même patient, même jour, même montant)", fix: "Annuler l'une des deux factures", blocking: true },
  reference_manquante: { label: "Gratuité sans référence (parcours de soins) ni passage aux urgences", fix: "Joindre la fiche de référence entrante du patient", blocking: true },
  bon_manquant: { label: "Bon de prise en charge exigé par l'organisme et absent", fix: "Rattacher le bon à la facture (Tiers payant › Bons)", blocking: true },
  droits_non_verifies: { label: "Droits CSU non vérifiés dans les 30 jours", fix: "Vérifier les droits en ligne", blocking: false },
  sans_diagnostic: { label: "Pas de diagnostic (CIM-10) pour ces soins", fix: "Faire coder le diagnostic par le médecin", blocking: false },
  taux_different: { label: "Taux différent de celui de l'organisme", fix: "Vérifier le taux appliqué", blocking: false },
  plafond_atteint: { label: "Plafond annuel du bénéficiaire atteint : part de l'organisme écrêtée", fix: "Facturer l'excédent au patient (déjà calculé)", blocking: false },
  depot_tardif: { label: "Dépôt tardif (délai de l'organisme dépassé)", fix: "Joindre une justification", blocking: false },
  rejets_anterieurs: { label: "Factures déjà rejetées par cet organisme pour ce patient", fix: "Relire le motif des rejets précédents", blocking: false },
};
