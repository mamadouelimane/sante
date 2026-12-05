// Paramétrage des programmes : passage entre la définition d'un programme et le formulaire de l'éditeur.
import type { Band, Metric, Program, Tone } from "@/lib/care-programs";

export const slug = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40);

export const TONE_FR: Record<Tone, string> = { ok: "bon", warn: "moyen", danger: "mauvais", neutral: "neutre" };
const TONE_OF: Record<string, Tone> = { bon: "ok", moyen: "warn", mauvais: "danger", neutre: "neutral", ok: "ok", warn: "warn", danger: "danger", neutral: "neutral" };
const num = (s: string | undefined) => { const t = (s ?? "").trim().replace(",", "."); if (!t) return undefined; const n = Number(t); return Number.isFinite(n) ? n : NaN; };

/** Libellés « clé = Libellé », une ligne chacun. */
export const dictToText = (d: Record<string, string> | undefined) => Object.entries(d ?? {}).map(([k, v]) => `${k} = ${v}`).join("\n");
export function textToDict(t: string, what: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of t.split("\n").map((l) => l.trim()).filter(Boolean)) {
    const [a, b] = line.includes("=") ? [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1)] : [line, line];
    const label = b.trim(), key = slug(line.includes("=") ? a : label);
    if (!label || !key) throw new Error(`${what} : ligne « ${line} » illisible.`);
    if (out[key]) throw new Error(`${what} : « ${label} » figure deux fois.`);
    out[key] = label;
  }
  return out;
}

export const choicesToText = (c: { value: string; label: string; tone: Tone }[] | undefined) => (c ?? []).map((x) => `${x.value} = ${x.label} | ${TONE_FR[x.tone]}`).join("\n");
export function textToChoices(t: string) {
  return t.split("\n").map((l) => l.trim()).filter(Boolean).map((line) => {
    const [left, tone = ""] = line.split("|").map((x) => x.trim());
    const [k, lab] = left.includes("=") ? [left.slice(0, left.indexOf("=")), left.slice(left.indexOf("=") + 1).trim()] : [left, left];
    const tn = TONE_OF[tone.toLowerCase()];
    if (!lab || !slug(k)) throw new Error(`Résultat : ligne « ${line} » illisible.`);
    if (!tn) throw new Error(`Résultat « ${lab} » : précisez bon, moyen, mauvais ou neutre après une barre verticale.`);
    return { value: slug(k), label: lab, tone: tn };
  });
}

export const bandsToText = (b: Band[] | undefined) => (b ?? []).map((x) => `${x.from ?? ""} | ${x.upTo ?? ""} | ${x.label} | ${TONE_FR[x.tone]}`.replace(/\./g, ",")).join("\n");
export function textToBands(t: string): Band[] {
  return t.split("\n").map((l) => l.trim()).filter(Boolean).map((line) => {
    const [a, b, label, tone] = line.split("|").map((x) => x.trim());
    const from = num(a), upTo = num(b), tn = TONE_OF[(tone ?? "").toLowerCase()];
    if (!label || Number.isNaN(from) || Number.isNaN(upTo) || !tn || (from == null && upTo == null)) throw new Error(`Classe « ${line} » illisible : écrivez « de | à | libellé | bon, moyen ou mauvais ».`);
    return { from, upTo, label, tone: tn };
  });
}

export const listToText = (l: string[] | undefined) => (l ?? []).join(", ");
export const textToList = (t: string) => t.split(/[,;\n]/).map((x) => x.trim()).filter(Boolean);

type Get = (k: string) => string;
/** Lit le formulaire de l'éditeur et construit la définition ; lève une erreur lisible sinon. */
export function buildProgram(kind: Program["kind"], key: string, get: Get, getAll: (k: string) => string[], previous?: Program): Program {
  const title = get("title").trim(), summary = get("summary").trim();
  if (title.length < 3) throw new Error("Donnez un titre au programme (3 caractères au moins).");
  if (!summary) throw new Error("Décrivez le programme en une phrase.");
  if (kind === "suivi") {
    const prev = previous?.kind === "suivi" ? previous.metrics : [];
    const metrics: Metric[] = [];
    const labels = getAll("ml"), units = getAll("mu"), goals = getAll("mg"), keys = getAll("mk"), sources = getAll("ms");
    labels.forEach((label, i) => {
      if (!label.trim()) return;
      const k = keys[i] || slug(label);
      if (metrics.some((m) => m.key === k)) throw new Error(`Mesure « ${label} » en double.`);
      const src = (sources[i] ?? "").trim();
      let source = prev.find((m) => m.key === k)?.source;
      if (src) { const [form, path] = src.split(":").map((x) => x.trim()); if (!form || !/^(data|results)\.[a-z0-9_]+$/.test(path ?? "")) throw new Error(`Mesure « ${label} » : la reprise s'écrit « formulaire : data.champ ».`); source = { form, path }; }
      else source = undefined;
      metrics.push({ key: k, label: label.trim(), unit: (units[i] ?? "").trim(), goal: goals[i] === "min" ? "min" : "max", ...(source ? { source } : {}) });
    });
    if (!metrics.length) throw new Error("Ajoutez au moins une mesure à suivre.");
    const months = Number(get("months"));
    if (!(months >= 1 && months <= 24)) throw new Error("Rythme des visites : de 1 à 24 mois.");
    return { kind, key, title, summary, metrics, months, treatmentHint: get("treatmentHint").trim() || undefined };
  }
  if (kind === "parcours") {
    const procedure = get("procedure").trim() || title;
    const sides: Record<string, string> | undefined = get("sides") === "2" ? { droite: "Droite", gauche: "Gauche" } : get("sides") === "3" ? { droite: "Droite", gauche: "Gauche", bilaterale: "Bilatérale" } : undefined;
    const techniques = textToDict(get("techniques"), "Techniques"), complications = textToDict(get("complications"), "Complications");
    const delay = Number(get("delay") || 0);
    if (!(delay >= 0 && delay <= 730)) throw new Error("Délai du résultat : de 0 à 730 jours.");
    const outLabel = get("outcome_label").trim();
    if (!outLabel) throw new Error("Nommez le résultat attendu (ex. « Suites à un mois »).");
    const outcome = get("outcome_type") === "chiffre"
      ? { label: outLabel, unit: get("outcome_unit").trim() || undefined, delayDays: delay, bands: textToBands(get("bands")) }
      : { label: outLabel, delayDays: delay, choices: textToChoices(get("choices")) };
    if ((outcome.bands ?? outcome.choices ?? []).length < 2) throw new Error("Le résultat se classe en deux catégories au moins.");
    const preLabel = get("pre_label").trim();
    return { kind, key, title, summary, procedure, ...(sides ? { sides } : {}), ...(preLabel ? { pre: { label: preLabel, unit: get("pre_unit").trim() || undefined } } : {}), techniques, complications, outcome };
  }
  const icd = textToList(get("icd")).map((x) => x.toUpperCase());
  const minAge = num(get("minAge")), maxAge = num(get("maxAge")), maxAgeMonths = num(get("maxAgeMonths"));
  if ([minAge, maxAge, maxAgeMonths].some((x) => Number.isNaN(x))) throw new Error("Âges : nombres entiers.");
  const sex = get("sex") === "F" || get("sex") === "M" ? (get("sex") as "F" | "M") : undefined;
  if (!icd.length && minAge == null && maxAge == null && maxAgeMonths == null && !sex) throw new Error("Décrivez la population : diagnostics, âge ou sexe.");
  const forms = textToList(get("forms")).map((x) => { const [form, field] = x.split(":").map((y) => y.trim()); return field ? { form, field } : { form }; });
  const lab = textToList(get("lab")).map((x) => (x.includes("%") ? x : `%${x}%`)), imaging = textToList(get("imaging")).map((x) => (x.includes("%") ? x : `%${x}%`));
  if (!forms.length && !lab.length && !imaging.length) throw new Error("Indiquez l'examen attendu : formulaire, analyse ou examen d'imagerie.");
  const months = num(get("months"));
  if (Number.isNaN(months) || (months != null && !(months >= 1 && months <= 120))) throw new Error("Intervalle : de 1 à 120 mois, ou vide pour un examen unique.");
  return { kind, key, title, summary, months: months ?? null,
    population: { label: get("population_label").trim() || "Population du programme", ...(icd.length ? { icd } : {}), ...(minAge != null ? { minAge } : {}), ...(maxAge != null ? { maxAge } : {}), ...(maxAgeMonths != null ? { maxAgeMonths } : {}), ...(sex ? { sex } : {}) },
    evidence: { label: get("evidence_label").trim() || "Examen de dépistage", ...(forms.length ? { forms } : {}), ...(lab.length ? { lab } : {}), ...(imaging.length ? { imaging } : {}) } };
}
