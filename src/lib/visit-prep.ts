// Préparation de la consultation par le patient : ses réponses, puis les points à aborder proposés au médecin.
export const PREP_FIELDS = [
  ["motif", "Pourquoi venez-vous consulter ?", "Ex. : douleurs au ventre, renouvellement de traitement"],
  ["depuis", "Depuis quand ?", "Ex. : 3 jours, depuis le mois dernier"],
  ["symptomes", "Ce que vous ressentez", "Fièvre, toux, fatigue, douleur (où, quand)…"],
  ["traitements", "Médicaments que vous prenez en ce moment", "Y compris les traitements traditionnels"],
  ["questions", "Les questions que vous voulez poser au médecin", "Une question par ligne"],
] as const;
export type PrepAnswers = Partial<Record<(typeof PREP_FIELDS)[number][0], string>>;

export const PREP_SYSTEM = `Tu aides un médecin d'un hôpital sénégalais à préparer une consultation. Le patient a répondu à un questionnaire,
en français ou en wolof. Propose au médecin une liste courte (3 à 7 points) des sujets à aborder, en français médical clair,
en reprenant fidèlement ce que dit le patient (traduis le wolof), sans diagnostic ni conseil. Signale en premier tout signe qui pourrait être grave
(« À voir en priorité : … ») s'il est mentionné. Inclus les questions du patient. Réponds uniquement en JSON : {"points": ["…"]}`;

/** Sans IA : les réponses deviennent directement les points, questions comprises. */
export function topicsFromRules(a: PrepAnswers) {
  const t: string[] = [];
  if (a.motif) t.push(`Motif déclaré : ${a.motif}${a.depuis ? ` (depuis ${a.depuis})` : ""}`);
  if (a.symptomes) t.push(`Symptômes décrits : ${a.symptomes}`);
  if (a.traitements) t.push(`Traitements en cours à vérifier : ${a.traitements}`);
  for (const q of (a.questions ?? "").split(/\n+/).map((x) => x.trim()).filter(Boolean)) t.push(`Question du patient : ${q}`);
  return t.slice(0, 10);
}
