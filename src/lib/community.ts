// Prise en charge communautaire (PCIME-C / iCCM, OMS-UNICEF) : conclusions calculées sur le téléphone de l'agent,
// sans réseau. L'agent traite à domicile les cas simples et réfère tout signe de danger.

export const AGENT_KIND: Record<string, string> = { asc: "Agent de santé communautaire", relais: "Relais communautaire", bajenu_gox: "Bajenu gox", matrone: "Matrone", autre: "Autre" };
export const VISIT_KIND: Record<string, string> = { enfant_malade: "Enfant malade (2 mois – 5 ans)", grossesse: "Femme enceinte", nouveau_ne: "Nouveau-né (0 – 2 mois)", relance: "Visite confiée par le centre", menage: "Visite du ménage" };

export type ChildInput = {
  ageMonths: number; cough?: boolean; coughDays?: number; breaths?: number; chestIndrawing?: boolean;
  diarrhea?: boolean; diarrheaDays?: number; blood?: boolean; fever?: boolean; feverDays?: number; tdr?: "positif" | "negatif" | "non_fait";
  convulsions?: boolean; unableToDrink?: boolean; vomitsEverything?: boolean; lethargic?: boolean; muac?: number; oedema?: boolean;
};
export type Conclusion = { classification: string; treatment: string; referred: boolean; reason: string | null; danger: string[] };

export function fastBreathing(ageMonths: number, breaths?: number) {
  if (!breaths) return false;
  return ageMonths < 12 ? breaths >= 50 : breaths >= 40;
}

export function classifyChild(i: ChildInput): Conclusion {
  const danger: string[] = [];
  if (i.ageMonths < 2) danger.push("Moins de 2 mois : examen du nouveau-né au centre");
  if (i.convulsions) danger.push("Convulsions");
  if (i.unableToDrink) danger.push("Ne peut pas boire ni téter");
  if (i.vomitsEverything) danger.push("Vomit tout");
  if (i.lethargic) danger.push("Léthargique ou inconscient");
  if (i.chestIndrawing) danger.push("Tirage sous-costal");
  if (i.cough && (i.coughDays ?? 0) >= 21) danger.push("Toux depuis 3 semaines ou plus");
  if (i.diarrhea && (i.diarrheaDays ?? 0) >= 14) danger.push("Diarrhée depuis 14 jours ou plus");
  if (i.diarrhea && i.blood) danger.push("Sang dans les selles");
  if (i.fever && (i.feverDays ?? 0) >= 7) danger.push("Fièvre depuis 7 jours ou plus");
  if (i.muac !== undefined && i.muac > 0 && i.muac < 115) danger.push("PB rouge (< 115 mm)");
  if (i.oedema) danger.push("Œdèmes des deux pieds");
  const cls: string[] = [], tx: string[] = [];
  if (i.fever) {
    if (i.tdr === "positif") { cls.push("Paludisme simple (TDR positif)"); tx.push("CTA (artéméther-luméfantrine) selon l'âge, 3 jours"); }
    else if (i.tdr === "negatif") cls.push("Fièvre, TDR négatif : revoir dans 2 jours");
    else { cls.push("Fièvre sans TDR"); danger.push("TDR non fait : référer"); }
  }
  if (i.diarrhea && !i.blood && (i.diarrheaDays ?? 0) < 14) { cls.push("Diarrhée simple"); tx.push("SRO + zinc 10 jours"); }
  if (i.cough && fastBreathing(i.ageMonths, i.breaths)) { cls.push("Pneumonie (respiration rapide)"); tx.push("Amoxicilline 5 jours"); }
  else if (i.cough) cls.push("Toux simple : conseils");
  if (i.muac !== undefined && i.muac >= 115 && i.muac < 125) { cls.push("PB jaune : malnutrition modérée"); tx.push("Conseils nutritionnels, orienter vers le programme de nutrition"); }
  const referred = danger.length > 0;
  return {
    classification: referred ? `Signe de danger : ${danger.join(", ")}` : cls.join(" ; ") || "Pas de maladie grave constatée",
    treatment: referred ? "Référer en urgence au centre de santé (première dose avant le départ si prévue par le protocole)" : tx.join(" ; ") || "Conseils à la famille",
    referred, reason: referred ? danger.join(", ") : null, danger,
  };
}

export const PREGNANCY_DANGER: Record<string, string> = {
  saignement: "Saignement vaginal", convulsions: "Convulsions", cephalees: "Maux de tête violents ou vision trouble", fievre: "Fièvre",
  douleur: "Douleurs abdominales intenses", oedemes: "Gonflement du visage ou des mains", mouvements: "Le bébé bouge moins", liquide: "Perte des eaux",
};
export const NEWBORN_DANGER: Record<string, string> = {
  tete_mal: "Ne tète pas bien", convulsions: "Convulsions", respiration: "Respiration rapide (60/min ou plus)", tirage: "Tirage sous-costal",
  temperature: "Corps chaud ou froid", inerte: "Ne bouge que si on le stimule", cordon: "Cordon rouge ou qui suinte", jaunisse: "Jaunisse des paumes ou des plantes",
};

export function classifySigns(kind: "grossesse" | "nouveau_ne", signs: string[], extra?: { ancVisits?: number }): Conclusion {
  const ref = kind === "grossesse" ? PREGNANCY_DANGER : NEWBORN_DANGER;
  const danger = signs.filter((s) => ref[s]).map((s) => ref[s]);
  if (danger.length) return { classification: `Signe de danger : ${danger.join(", ")}`, treatment: "Référer en urgence au centre de santé", referred: true, reason: danger.join(", "), danger };
  if (kind === "grossesse") {
    const anc = extra?.ancVisits ?? 0;
    return { classification: "Grossesse sans signe de danger", treatment: anc < 4 ? `Encourager la consultation prénatale (${anc} faite(s)), moustiquaire, accouchement au centre` : "Moustiquaire, préparer l'accouchement au centre", referred: false, reason: null, danger };
  }
  return { classification: "Nouveau-né sans signe de danger", treatment: "Allaitement exclusif, garder au chaud, soins du cordon", referred: false, reason: null, danger };
}

// ---------------------------------------------------------------- stockage sur le téléphone
export type AgentHousehold = { uid: string; head_name: string; locality: string; phone?: string; members: number; under5: number; pregnant: number; lat?: number; lng?: number; at: string };
export type AgentVisit = {
  uid: string; kind: string; household_uid?: string; tracing_id?: string; person_name?: string; age_months?: number; sex?: string;
  data: Record<string, unknown>; classification: string; treatment: string; referred: boolean; referral_reason?: string | null; outcome?: string; notes?: string; at: string;
};
export type Roadmap = { agent: { name: string; zone: string; clinic: string }; visits: { id: string; planned_on: string | null; name: string; sex: string | null; address: string | null; phone: string | null }[]; at: string };
