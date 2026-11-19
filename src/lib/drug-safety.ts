/** Contrôles de sécurité de la prescription, partagés entre l'écran (alerte immédiate)
 *  et le serveur (contrôle définitif avant enregistrement). */

export type DrugRef = { id: string; dci: string; name?: string | null; allergens: string[]; high_risk: boolean; form?: string; strength?: string | null; atc?: string | null };
export type Alert = { level: "danger" | "warn"; drugId: string; text: string };

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();

/** Interactions majeures fréquentes (paires de DCI, insensibles aux accents). */
const INTERACTIONS: [string, string, string][] = [
  ["ibuprofene", "heparine", "risque hémorragique (AINS + anticoagulant)"],
  ["diclofenac", "heparine", "risque hémorragique (AINS + anticoagulant)"],
  ["ibuprofene", "diclofenac", "association de deux AINS"],
  ["ibuprofene", "furosemide", "insuffisance rénale (AINS + diurétique)"],
  ["captopril", "chlorure de potassium", "hyperkaliémie (IEC + potassium)"],
  ["morphine", "diazepam", "dépression respiratoire (opiacé + benzodiazépine)"],
  ["tramadol", "diazepam", "dépression respiratoire (opiacé + benzodiazépine)"],
  ["morphine", "tramadol", "association de deux opiacés"],
  ["ciprofloxacine", "glibenclamide", "hypoglycémie (quinolone + sulfamide hypoglycémiant)"],
  ["cotrimoxazole", "glibenclamide", "hypoglycémie (sulfamide + sulfamide hypoglycémiant)"],
  ["metronidazole", "heparine", "majoration de l'effet anticoagulant"],
  ["fluconazole", "glibenclamide", "hypoglycémie"],
  ["gentamicine", "furosemide", "toxicité rénale et auditive"],
  ["quinine", "artemether + lumefantrine", "allongement du QT"],
];

function allergyHit(allergies: string[], d: DrugRef) {
  const words = [d.dci, d.name ?? "", ...d.allergens].map(norm).filter(Boolean);
  return allergies.map(norm).filter(Boolean).find((a) => words.some((w) => w.includes(a) || a.includes(w)));
}

/** @param lines les médicaments de la nouvelle ordonnance
 *  @param current les médicaments des ordonnances encore actives du patient */
export function checkPrescription(allergies: string[], lines: DrugRef[], current: DrugRef[] = []): Alert[] {
  const out: Alert[] = [];
  const seen = new Map<string, DrugRef>();
  for (const d of lines) {
    const hit = allergyHit(allergies, d);
    if (hit) out.push({ level: "danger", drugId: d.id, text: `Allergie déclarée « ${hit} » : ${d.dci} est contre-indiqué.` });
    const k = norm(d.dci);
    if (seen.has(k)) out.push({ level: "warn", drugId: d.id, text: `${d.dci} figure deux fois sur l'ordonnance.` });
    seen.set(k, d);
    if (current.some((c) => norm(c.dci) === k)) out.push({ level: "warn", drugId: d.id, text: `${d.dci} est déjà en cours sur une autre ordonnance.` });
    if (d.high_risk) out.push({ level: "warn", drugId: d.id, text: `${d.dci} est un médicament à haut risque : double vérification de la dose.` });
  }
  const all = [...lines, ...current];
  const reported = new Set<string>();
  for (const [a, b, why] of INTERACTIONS) {
    const da = all.find((d) => norm(d.dci) === a);
    const db = all.find((d) => norm(d.dci) === b);
    const inNew = lines.some((d) => norm(d.dci) === a || norm(d.dci) === b);
    if (da && db && inNew && !reported.has(a + b)) {
      reported.add(a + b);
      out.push({ level: "danger", drugId: (lines.find((d) => norm(d.dci) === b) ?? da).id, text: `Interaction ${da.dci} + ${db.dci} : ${why}.` });
    }
  }
  return out;
}

/** Traitement en cours : lignes d'ordonnance non annulée dont la durée n'est pas encore écoulée (un jour de marge). */
export function currentDrugs(rows: unknown): DrugRef[] {
  const now = Date.now();
  return ((rows ?? []) as { duration_days: number; drug: DrugRef; prescription: { created_at: string } }[])
    .filter((x) => new Date(x.prescription.created_at).getTime() + (x.duration_days + 1) * 86_400_000 >= now)
    .map((x) => x.drug);
}
