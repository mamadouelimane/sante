export const PROFESSION: Record<string, { label: string; body: string }> = {
  medecin: { label: "Médecin", body: "Ordre national des médecins du Sénégal" },
  chirurgien_dentiste: { label: "Chirurgien-dentiste", body: "Ordre national des chirurgiens-dentistes du Sénégal" },
  pharmacien: { label: "Pharmacien", body: "Ordre national des pharmaciens du Sénégal" },
  sage_femme: { label: "Sage-femme", body: "Ordre national des sages-femmes du Sénégal" },
  infirmier: { label: "Infirmier(ère)", body: "Ordre national des infirmiers et infirmières du Sénégal" },
  technicien_labo: { label: "Technicien de laboratoire", body: "" },
  technicien_imagerie: { label: "Manipulateur d'imagerie", body: "" },
  kinesitherapeute: { label: "Kinésithérapeute", body: "" },
  autre: { label: "Autre", body: "" },
};
/** Professions pour lesquelles l'inscription à un Ordre est obligatoire. */
export const ORDERED = ["medecin", "chirurgien_dentiste", "pharmacien", "sage_femme", "infirmier"];
