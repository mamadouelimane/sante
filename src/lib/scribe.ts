// Scribe d'ambiance : la consultation est enregistrée (avec l'accord du patient) par tranches de quelques minutes,
// chaque tranche est transcrite, puis la note structurée et les codes sont proposés. Rien n'est conservé :
// ni le son, ni la transcription ; le médecin relit et insère lui-même chaque partie dans le dossier.
export const SCRIBE_SYSTEM_AUDIO = `Tu transcris une consultation médicale enregistrée dans un hôpital sénégalais (français, parfois wolof).
Règles : transcription fidèle en français ; préfixe chaque prise de parole par « Médecin : » ou « Patient : » (ou « Accompagnant : ») selon le contexte ;
les passages en wolof sont traduits en français et suivis de « [wolof] » ; mots inaudibles : « [inaudible] » ; aucun commentaire, aucun avis.`;

export const SCRIBE_SYSTEM_NOTE = `Tu es l'assistant de documentation d'un médecin. À partir de la transcription d'une consultation, rédige la note médicale.
Règles impératives : n'écris QUE ce qui a été dit ; n'invente aucun signe, résultat, dose ou diagnostic ; si une rubrique n'a pas été abordée, laisse-la vide ;
distingue ce que dit le patient (anamnèse) de ce que constate le médecin (examen) ; un antécédent familial n'est pas un problème du patient ;
style télégraphique médical français. Réponds uniquement en JSON :
{"motif": "", "anamnese": "", "examen": "", "diagnostic": "", "conduite": "", "ordonnance": "un médicament par ligne : nom, dosage, posologie, durée", "points_a_verifier": ["…"]}`;

export const CODING_SYSTEM = `Tu es codeur médical (CIM-10 OMS). À partir de la note de consultation, propose les codes CIM-10 les plus précis possibles
pour les diagnostics ÉTABLIS ou fortement suspectés par le médecin (jamais pour un symptôme écarté ou un antécédent familial), et choisis dans le catalogue fourni
les actes effectivement réalisés pendant la consultation. Réponds uniquement en JSON :
{"diagnostics": [{"code": "A01.0", "libelle": "", "justification": "phrase courte tirée de la note"}], "actes": [{"id": "identifiant du catalogue", "justification": ""}]}`;

export type ScribeNote = { motif: string; anamnese: string; examen: string; diagnostic: string; conduite: string; ordonnance: string; points_a_verifier: string[] };
export type CodeSugg = { code: string; label: string; evidence: string };
export type ActSugg = { id: string; code: string; label: string; evidence: string };

/** Texte des observations à insérer dans le champ du dossier. */
export function noteToObservation(n: ScribeNote) {
  return [["Motif", n.motif], ["Anamnèse", n.anamnese], ["Examen", n.examen], ["Conduite à tenir", n.conduite]]
    .filter(([, v]) => v && v.trim()).map(([k, v]) => `${k} : ${v.trim()}`).join("\n");
}
