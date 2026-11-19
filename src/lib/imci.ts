/** PCIME (OMS, enfants de 2 à 59 mois) : classification par signes et traitements recommandés.
 *  Rouge = référence urgente, jaune = traitement spécifique au centre, vert = prise en charge à domicile.
 *  Aide à la décision : l'agent de santé reste responsable de la classification finale. */
export type Color = "rouge" | "jaune" | "vert";
export type ImciClass = { domain: string; label: string; color: Color; treatments: string[] };
export type ImciInput = {
  ageMonths: number; weightKg: number | null; temp: number | null;
  danger: { unableDrink: boolean; vomitsAll: boolean; convulsions: boolean; lethargic: boolean; convulsingNow: boolean };
  cough: { present: boolean; days: number | null; rr: number | null; indrawing: boolean; stridor: boolean; spo2: number | null };
  diarrhea: { present: boolean; days: number | null; blood: boolean; restless: boolean; sunkenEyes: boolean; drinking: "normal" | "avide" | "difficile"; skinPinch: "normal" | "lent" | "tres_lent" };
  fever: { present: boolean; days: number | null; stiffNeck: boolean; tdr: "positif" | "negatif" | "non_fait" };
  nutrition: { oedema: boolean; muacMm: number | null; appetite: "reussi" | "echoue" | "non_fait" };
  anemia: { pallor: "aucune" | "legere" | "severe" };
};

const rank: Record<Color, number> = { vert: 0, jaune: 1, rouge: 2 };
export const worst = (cs: ImciClass[]): Color => cs.reduce<Color>((w, c) => (rank[c.color] > rank[w] ? c.color : w), "vert");

/** Doses usuelles selon le poids (tableaux PCIME) ; à vérifier par l'agent. */
function doses(w: number | null, age: number) {
  const kg = w ?? 0;
  const amox = kg ? `${Math.round((kg * 40) / 125) * 125} mg (≈ 40 mg/kg)` : "40 mg/kg";
  const al = kg >= 25 ? "3 comprimés" : kg >= 15 ? "2 comprimés" : kg >= 5 ? "1 comprimé" : "selon le poids";
  const zinc = age < 6 ? "10 mg (½ comprimé)" : "20 mg (1 comprimé)";
  const cipro = kg ? `${Math.round(kg * 15)} mg (15 mg/kg)` : "15 mg/kg";
  const sro = kg ? `${Math.round(kg * 75)} ml` : "75 ml/kg";
  const ringer = kg ? `${Math.round(kg * 100)} ml` : "100 ml/kg";
  return { amox, al, zinc, cipro, sro, ringer };
}

export function classify(i: ImciInput): ImciClass[] {
  const out: ImciClass[] = [];
  const d = doses(i.weightKg, i.ageMonths);
  const anyDanger = Object.values(i.danger).some(Boolean);
  const preRef = ["Première dose d'antibiotique (ceftriaxone IM ou ampicilline + gentamicine IM)", "Prévenir l'hypoglycémie (lait ou eau sucrée)", "Référer d'URGENCE vers l'hôpital"];
  if (anyDanger) out.push({ domain: "Signes généraux de danger", label: "Signe général de danger", color: "rouge", treatments: [...preRef, ...(i.danger.convulsingNow ? ["Diazépam intrarectal si convulsions en cours"] : [])] });

  // toux ou difficultés respiratoires
  if (i.cough.present) {
    const fast = i.cough.rr !== null && (i.ageMonths < 12 ? i.cough.rr >= 50 : i.cough.rr >= 40);
    if (anyDanger || i.cough.stridor || (i.cough.spo2 !== null && i.cough.spo2 < 90))
      out.push({ domain: "Toux ou difficultés respiratoires", label: "Pneumonie grave ou maladie très grave", color: "rouge", treatments: preRef });
    else if (fast || i.cough.indrawing)
      out.push({ domain: "Toux ou difficultés respiratoires", label: "Pneumonie", color: "jaune", treatments: [`Amoxicilline ${d.amox} 2 fois par jour pendant 5 jours`, "Soulager la toux par un remède sans danger", "Revoir dans 3 jours"] });
    else out.push({ domain: "Toux ou difficultés respiratoires", label: "Toux ou rhume (pas de pneumonie)", color: "vert", treatments: ["Soulager la toux par un remède sans danger", "Revenir immédiatement si la respiration devient rapide ou difficile"] });
    if ((i.cough.days ?? 0) > 14) out.push({ domain: "Toux ou difficultés respiratoires", label: "Toux depuis plus de 14 jours", color: "jaune", treatments: ["Rechercher une tuberculose (référer pour bilan)"] });
  }

  // diarrhée
  if (i.diarrhea.present) {
    const sev = [i.danger.lethargic, i.diarrhea.sunkenEyes, i.diarrhea.drinking === "difficile" || i.danger.unableDrink, i.diarrhea.skinPinch === "tres_lent"].filter(Boolean).length;
    const some = [i.diarrhea.restless, i.diarrhea.sunkenEyes, i.diarrhea.drinking === "avide", i.diarrhea.skinPinch === "lent"].filter(Boolean).length;
    let dehyd: "severe" | "evidente" | "aucune" = "aucune";
    if (sev >= 2) { dehyd = "severe"; out.push({ domain: "Diarrhée", label: "Déshydratation sévère", color: "rouge", treatments: [`Plan C : Ringer lactate ${d.ringer} (100 ml/kg)`, "Si référence impossible sur place : SRO par sonde", "Référer d'URGENCE si l'enfant a une autre classification grave"] }); }
    else if (some >= 2) { dehyd = "evidente"; out.push({ domain: "Diarrhée", label: "Signes évidents de déshydratation", color: "jaune", treatments: [`Plan B : SRO ${d.sro} en 4 heures au centre`, `Zinc ${d.zinc} pendant 10 jours`, "Revoir dans 5 jours si pas d'amélioration"] }); }
    else out.push({ domain: "Diarrhée", label: "Pas de déshydratation", color: "vert", treatments: ["Plan A : liquides supplémentaires et SRO à domicile", `Zinc ${d.zinc} pendant 10 jours`, "Continuer l'alimentation"] });
    if ((i.diarrhea.days ?? 0) >= 14) out.push(dehyd !== "aucune"
      ? { domain: "Diarrhée", label: "Diarrhée persistante sévère", color: "rouge", treatments: ["Traiter la déshydratation avant la référence", "Référer à l'hôpital"] }
      : { domain: "Diarrhée", label: "Diarrhée persistante", color: "jaune", treatments: ["Conseils d'alimentation", "Vitamine A", `Zinc ${d.zinc} pendant 10 jours`, "Revoir dans 5 jours"] });
    if (i.diarrhea.blood) out.push({ domain: "Diarrhée", label: "Dysenterie", color: "jaune", treatments: [`Ciprofloxacine ${d.cipro} 2 fois par jour pendant 3 jours`, "Revoir dans 3 jours"] });
  }

  // fièvre (zone d'endémie palustre)
  if (i.fever.present || (i.temp ?? 0) >= 37.5) {
    if (anyDanger || i.fever.stiffNeck) out.push({ domain: "Fièvre", label: "Maladie fébrile très grave", color: "rouge", treatments: ["Artésunate (rectal ou IM) avant la référence", ...preRef, "Paracétamol si fièvre ≥ 38,5 °C"] });
    else if (i.fever.tdr === "positif") out.push({ domain: "Fièvre", label: "Paludisme", color: "jaune", treatments: [`Artéméther-luméfantrine ${d.al} 2 fois par jour pendant 3 jours`, "Paracétamol si fièvre ≥ 38,5 °C", "Revoir dans 3 jours si la fièvre persiste"] });
    else if (i.fever.tdr === "negatif") out.push({ domain: "Fièvre", label: "Fièvre : pas de paludisme", color: "vert", treatments: ["Rechercher une autre cause de fièvre", "Paracétamol si fièvre ≥ 38,5 °C", "Revoir dans 3 jours si la fièvre persiste"] });
    else out.push({ domain: "Fièvre", label: "Fièvre : test de diagnostic rapide à faire", color: "jaune", treatments: ["Faire le TDR du paludisme avant tout traitement antipaludique"] });
    if ((i.fever.days ?? 0) >= 7) out.push({ domain: "Fièvre", label: "Fièvre depuis 7 jours ou plus", color: "rouge", treatments: ["Référer pour bilan"] });
  }

  // nutrition
  const muac = i.nutrition.muacMm;
  const complicated = out.some((c) => c.color === "rouge") || i.nutrition.appetite === "echoue";
  if (i.nutrition.oedema || (muac !== null && muac < 115)) {
    if (complicated || i.nutrition.oedema) out.push({ domain: "Nutrition", label: "Malnutrition aiguë sévère compliquée", color: "rouge", treatments: ["Première dose d'antibiotique", "Prévenir l'hypoglycémie et l'hypothermie", "Référer d'URGENCE (unité de récupération nutritionnelle)"] });
    else out.push({ domain: "Nutrition", label: "Malnutrition aiguë sévère sans complication", color: "jaune", treatments: ["Aliment thérapeutique prêt à l'emploi (programme ambulatoire)", `Amoxicilline ${d.amox} 2 fois par jour pendant 5 jours`, "Revoir dans 7 jours"] });
  } else if (muac !== null && muac < 125) out.push({ domain: "Nutrition", label: "Malnutrition aiguë modérée", color: "jaune", treatments: ["Supplémentation nutritionnelle", "Conseils d'alimentation", "Revoir dans 30 jours"] });
  else if (muac !== null) out.push({ domain: "Nutrition", label: "Pas de malnutrition aiguë", color: "vert", treatments: ["Féliciter la mère, conseils d'alimentation selon l'âge"] });

  // anémie
  if (i.anemia.pallor === "severe") out.push({ domain: "Anémie", label: "Anémie grave", color: "rouge", treatments: ["Référer d'URGENCE"] });
  else if (i.anemia.pallor === "legere") out.push({ domain: "Anémie", label: "Anémie", color: "jaune", treatments: ["Fer pendant 14 jours", ...(i.ageMonths >= 12 ? [`Albendazole ${i.ageMonths >= 24 ? "400" : "200"} mg en une prise`] : []), "TDR du paludisme", "Revoir dans 14 jours"] });

  return out;
}
