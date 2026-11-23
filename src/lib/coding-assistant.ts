// Aide au codage CIM-10 à partir du texte libre : dictionnaire des termes courants (abréviations comprises),
// libellés du référentiel, et prise en compte des négations (« pas de », « absence de »…). Tout est calculé
// sur place : aucune donnée ne quitte l'établissement.
export const ENGINE = "regles-locales-v1";
export type Suggestion = { code: string; label: string; score: number; evidence: string[] };

export function norm(s: string) {
  return ` ${s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[’']/g, "'").replace(/[^a-z0-9+'-]+/g, " ").replace(/\s+/g, " ").trim()} `;
}
const NEG = ["pas de", "pas d'", "absence de", "absence d'", "sans", "non", "elimine", "eliminee", "negatif", "exclu", "exclue", "ni"];
const STOP = new Set(["sans", "precision", "autre", "autres", "aigue", "aigu", "chronique", "maladie", "infection", "syndrome", "trouble", "troubles", "etat", "precisee", "precises", "non", "type", "avec", "due", "cours"]);

/** Vrai si le terme trouvé à la position i est précédé, dans les 4 mots, d'une négation. */
function negated(text: string, i: number) {
  const before = text.slice(Math.max(0, i - 40), i).trim().split(" ").slice(-4).join(" ");
  return NEG.some((n) => ` ${before} `.includes(` ${n} `) || before.endsWith(` ${n.replace("'", "")}`) || before.endsWith(n));
}

export function suggestCodes(text: string, icd: { code: string; label: string }[], synonyms: { term: string; code: string }[], exclude: string[] = []): Suggestion[] {
  const t = norm(text);
  if (t.trim().length < 3) return [];
  const best = new Map<string, Suggestion>();
  const labelOf = new Map(icd.map((c) => [c.code, c.label]));
  const add = (code: string, score: number, ev: string) => {
    if (exclude.includes(code) || !labelOf.has(code)) return;
    const cur = best.get(code);
    if (!cur) best.set(code, { code, label: labelOf.get(code)!, score, evidence: [ev] });
    else { cur.score = Math.max(cur.score, score); if (!cur.evidence.includes(ev)) cur.evidence.push(ev); }
  };
  for (const s of synonyms) {
    const needle = norm(s.term);
    let from = 0, i: number;
    while ((i = t.indexOf(needle, from)) >= 0) {
      from = i + 1;
      if (negated(t, i)) continue;
      const words = s.term.split(/\s+/).length;
      add(s.code, words > 1 ? 0.95 : s.term.length <= 4 ? 0.75 : 0.85, s.term);
      break;
    }
  }
  // libellés du référentiel : tous les mots significatifs présents
  for (const c of icd) {
    const toks = norm(c.label).trim().split(" ").filter((w) => w.length >= 5 && !STOP.has(w));
    if (toks.length < 1) continue;
    const pos = toks.map((w) => t.indexOf(` ${w} `));
    if (pos.every((p) => p >= 0) && !pos.some((p) => negated(t, p))) add(c.code, toks.length > 1 ? 0.7 : 0.55, toks.join(" "));
  }
  // un code plus précis l'emporte sur son parent trouvé par les mêmes mots (ex. E11 plutôt que E14.9)
  const all = [...best.values()];
  const kept = all.filter((a) => !all.some((b) => b !== a && b.score >= a.score && a.evidence.every((e) => b.evidence.some((f) => f !== e && f.includes(e)))));
  return kept.sort((a, b) => b.score - a.score || a.code.localeCompare(b.code)).slice(0, 4).map((s) => ({ ...s, score: Math.round(s.score * 100) / 100 }));
}
