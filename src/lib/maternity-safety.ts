// Outils de sécurité de la naissance : guide de soins du travail OMS 2020, liste de contrôle OMS pour un accouchement sûr,
// hémorragie du post-partum (E-MOTIVE), MEOWS, classification de Robson, score de Bishop, suites de couches et surveillance néonatale.
import type { Obs } from "./partograph";

export type LcgObs = Obs & {
  fhr_decel: string | null; meconium: number | null; fetal_position: string | null; caput: number | null;
  companion: boolean | null; pain_relief: boolean | null; oral_fluid: boolean | null; posture: string | null; assessment: string | null; plan: string | null;
};
export type Alert = { level: "danger" | "warn"; text: string };
const H = 3600e3;
const hm = (ms: number) => { const m = Math.round(ms / 60e3); return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}` : `${m} min`; };

/** Durée limite (heures) passée à une même dilatation en phase active (OMS 2020) : au-delà, le travail est jugé prolongé. */
export const LCG_LIMIT_H: Record<number, number> = { 5: 6, 6: 5, 7: 3, 8: 2.5, 9: 2 };
export const DECEL: Record<string, string> = { N: "Aucune", E: "Précoces", L: "Tardives", V: "Variables" };
export const POSITION: Record<string, string> = { OA: "Occipito-antérieure", OP: "Occipito-postérieure", OT: "Occipito-transverse" };
export const LCG_LIQUOR: Record<string, string> = { I: "Poche intacte", C: "Liquide clair", M: "Liquide méconial", B: "Liquide sanglant", A: "Liquide absent" };

export function lcgActive(obs: LcgObs[]) {
  const first = obs.find((o) => o.cervix_cm !== null && Number(o.cervix_cm) >= 5);
  return first ? new Date(first.observed_at).getTime() : null;
}
export function secondStage(obs: LcgObs[]) {
  const full = obs.find((o) => o.cervix_cm !== null && Number(o.cervix_cm) >= 10);
  return full ? new Date(full.observed_at).getTime() : null;
}

/** Évaluation du guide : chaque valeur hors seuil OMS devient une alerte qui appelle une conduite à tenir notée par l'équipe. */
export function lcgAssess(obs: LcgObs[], para: number, membranesAt: string | null, now = Date.now()): { alerts: Alert[]; due: string[]; flags: Map<string, Set<string>> } {
  const alerts: Alert[] = [], due: string[] = [];
  const flags = new Map<string, Set<string>>();       // id de l'observation → champs hors seuil (affichés en rouge)
  const flag = (o: LcgObs & { id?: string }, k: string) => { const id = o.id ?? o.observed_at; if (!flags.has(id)) flags.set(id, new Set()); flags.get(id)!.add(k); };
  for (const o of obs) {
    if (o.companion === false) flag(o, "companion");
    if (o.pain_relief === false) flag(o, "pain_relief");
    if (o.oral_fluid === false) flag(o, "oral_fluid");
    if (o.posture === "couchee") flag(o, "posture");
    if (o.fhr !== null && (o.fhr < 110 || o.fhr >= 160)) flag(o, "fhr");
    if (o.fhr_decel === "L") flag(o, "fhr_decel");
    if (o.liquor === "B" || (o.liquor === "M" && (o.meconium ?? 0) >= 3)) flag(o, "liquor");
    if (o.fetal_position === "OP" || o.fetal_position === "OT") flag(o, "fetal_position");
    if ((o.caput ?? 0) >= 3) flag(o, "caput");
    if ((o.moulding ?? 0) >= 3) flag(o, "moulding");
    if (o.maternal_pulse !== null && (o.maternal_pulse < 60 || o.maternal_pulse >= 120)) flag(o, "maternal_pulse");
    if (o.bp_sys !== null && (o.bp_sys < 80 || o.bp_sys >= 140)) flag(o, "bp");
    if (o.bp_dia !== null && o.bp_dia >= 90) flag(o, "bp");
    if (o.temp !== null && (Number(o.temp) < 35 || Number(o.temp) >= 37.5)) flag(o, "temp");
    if (o.urine_protein && ["++", "+++"].includes(o.urine_protein)) flag(o, "urine");
    if (o.urine_acetone && ["++", "+++"].includes(o.urine_acetone)) flag(o, "urine");
    if (o.contractions_10min !== null && (o.contractions_10min <= 2 || o.contractions_10min > 5)) flag(o, "contractions");
    if (o.contraction_secs !== null && (o.contraction_secs < 20 || o.contraction_secs > 60)) flag(o, "contractions");
  }
  const last = <K extends keyof LcgObs>(k: K) => [...obs].reverse().find((o) => o[k] !== null && o[k] !== undefined);
  const f = last("fhr");
  if (f && (f.fhr! < 110 || f.fhr! >= 160)) alerts.push({ level: "danger", text: `Rythme cardiaque fœtal de base hors normes : ${f.fhr} bpm (110 à 159).` });
  const dc = last("fhr_decel");
  if (dc?.fhr_decel === "L") alerts.push({ level: "danger", text: "Décélérations tardives : souffrance fœtale possible, évaluation médicale immédiate." });
  const lq = last("liquor");
  if (lq?.liquor === "M" && (lq.meconium ?? 0) >= 3) alerts.push({ level: "danger", text: "Liquide méconial épais (+++) : surveillance continue, préparer la réanimation du nouveau-né." });
  if (lq?.liquor === "B") alerts.push({ level: "danger", text: "Liquide sanglant : rechercher un hématome rétroplacentaire ou un placenta prævia." });
  const pos = last("fetal_position");
  if (pos && pos.fetal_position !== "OA") alerts.push({ level: "warn", text: `Position fœtale ${POSITION[pos.fetal_position!].toLowerCase()} : risque de travail prolongé.` });
  const ct = last("contractions_10min");
  if (ct && ct.contractions_10min! > 5) alerts.push({ level: "danger", text: `Hypercinésie : ${ct.contractions_10min} contractions en 10 minutes${ct.oxytocin_drops ? " sous ocytocine : réduire ou arrêter la perfusion" : ""}.` });
  if (ct && ct.contractions_10min! <= 2 && lcgActive(obs)) alerts.push({ level: "warn", text: `Contractions insuffisantes (${ct.contractions_10min} en 10 minutes).` });
  const pu = last("maternal_pulse");
  if (pu && (pu.maternal_pulse! < 60 || pu.maternal_pulse! >= 120)) alerts.push({ level: "danger", text: `Pouls maternel à ${pu.maternal_pulse} : rechercher une hémorragie ou une infection.` });
  const bp = last("bp_sys");
  if (bp && (bp.bp_sys! >= 160 || bp.bp_dia! >= 110)) alerts.push({ level: "danger", text: `Tension sévèrement élevée (${bp.bp_sys}/${bp.bp_dia}) : risque d'éclampsie, protocole sulfate de magnésium.` });
  else if (bp && (bp.bp_sys! >= 140 || bp.bp_dia! >= 90)) alerts.push({ level: "warn", text: `Tension élevée (${bp.bp_sys}/${bp.bp_dia}) : rechercher une protéinurie.` });
  else if (bp && bp.bp_sys! < 80) alerts.push({ level: "danger", text: `Tension basse (${bp.bp_sys}/${bp.bp_dia}) : rechercher une hémorragie.` });
  const te = last("temp");
  if (te && Number(te.temp) >= 37.5) alerts.push({ level: Number(te.temp) >= 38 ? "danger" : "warn", text: `Température ${String(te.temp).replace(".", ",")} °C : rechercher une infection.` });
  for (const [k, label] of [["companion", "Pas d'accompagnant présent"], ["pain_relief", "Pas de soulagement de la douleur"], ["oral_fluid", "Pas d'apport oral"], ["posture", "Patiente maintenue couchée sur le dos"]] as const) {
    const o = last(k);
    if (o && (k === "posture" ? o.posture === "couchee" : o[k] === false)) alerts.push({ level: "warn", text: `Soins de soutien : ${label.toLowerCase()} (recommandation OMS).` });
  }
  // progression : temps passé à la même dilatation en phase active, puis durée de la 2e phase
  const cx = obs.filter((o) => o.cervix_cm !== null);
  const lastCx = cx.at(-1);
  if (lastCx && Number(lastCx.cervix_cm) >= 5 && Number(lastCx.cervix_cm) < 10) {
    const c = Math.floor(Number(lastCx.cervix_cm));
    const firstAt = cx.find((o) => Math.floor(Number(o.cervix_cm)) === c)!;
    const since = now - new Date(firstAt.observed_at).getTime();
    const limit = LCG_LIMIT_H[c];
    if (limit && since >= limit * H) alerts.push({ level: "danger", text: `Travail prolongé : ${c} cm depuis ${hm(since)} (limite OMS ${String(limit).replace(".", ",")} h à ${c} cm). Réévaluer et décider en équipe.` });
  }
  const s2 = secondStage(obs);
  if (s2) {
    const lim = para === 0 ? 3 : 2;
    if (now - s2 >= lim * H) alerts.push({ level: "danger", text: `Deuxième phase depuis ${hm(now - s2)} (limite ${lim} h ${para === 0 ? "chez une nullipare" : "chez une multipare"}).` });
  }
  if (membranesAt && now - new Date(membranesAt).getTime() > 18 * H) alerts.push({ level: "warn", text: `Membranes rompues depuis plus de 18 h : antibiothérapie selon protocole.` });
  const late = (k: keyof LcgObs, everyMin: number, label: string) => {
    const o = last(k);
    const since = o ? now - new Date(o.observed_at).getTime() : Infinity;
    if (since > everyMin * 60e3) due.push(o ? `${label} : dernière il y a ${hm(since)} (toutes les ${everyMin >= 60 ? `${everyMin / 60} h` : `${everyMin} min`})` : `${label} : aucune mesure`);
  };
  late("fhr", s2 ? 5 : 30, "Rythme cardiaque fœtal"); late("contractions_10min", 30, "Contractions"); late("maternal_pulse", 60, "Pouls");
  late("cervix_cm", s2 ? 60 : 240, "Toucher vaginal"); late("bp_sys", 240, "Tension"); late("temp", 240, "Température");
  return { alerts, due, flags };
}

// ---------------------------------------------------------------- liste de contrôle OMS pour un accouchement sûr
export const CHECK_PAUSES: { key: string; label: string; items: [string, string][] }[] = [
  { key: "admission", label: "À l'admission", items: [
    ["referral", "Besoin de transfert évalué selon les critères de l'établissement"],
    ["partograph", "Suivi du travail ouvert (guide OMS), commencé à 5 cm ou plus"],
    ["antibio", "Antibiotiques si température ≥ 38 °C, rupture > 18 h ou écoulement malodorant"],
    ["mgso4", "Sulfate de magnésium et antihypertenseur si TA ≥ 160/110 ou pré-éclampsie sévère"],
    ["hiv", "Statut VIH connu ; antirétroviraux si positif"],
    ["supplies", "Gants, savon, matériel de réanimation néonatale prêts"],
    ["companion", "Accompagnant encouragé à être présent et informé des signes de danger"]] },
  { key: "avant_expulsion", label: "Juste avant l'expulsion (ou la césarienne)", items: [
    ["antibio", "Antibiotiques si indiqués"],
    ["mgso4", "Sulfate de magnésium si indiqué"],
    ["supplies_mother", "Pour la mère : gants, savon, ocytocine 10 UI en seringue, sac collecteur gradué"],
    ["supplies_baby", "Pour le bébé : serviette, lame stérile, clamps, ballon et masque, aspirateur"],
    ["assistant", "Assistant identifié et prêt à aider si besoin"]] },
  { key: "apres_naissance", label: "Dans l'heure qui suit la naissance", items: [
    ["bleeding", "Saignement surveillé ; perte mesurée au sac gradué"],
    ["oxytocin", "Ocytocine dans la minute après la naissance"],
    ["antibio_mother", "Antibiotiques pour la mère si indiqués"],
    ["mgso4", "Sulfate de magnésium si indiqué"],
    ["antibio_baby", "Antibiotiques pour le bébé si indiqués"],
    ["baby_care", "Bébé séché, peau à peau, mise au sein dans l'heure"],
    ["special_care", "Bébé de petit poids ou malade orienté vers les soins spéciaux"]] },
  { key: "avant_sortie", label: "Avant la sortie", items: [
    ["mother_bleeding", "Saignement de la mère contrôlé"],
    ["antibio", "Antibiotiques de la mère et du bébé si indiqués"],
    ["baby_feeding", "Bébé tète bien"],
    ["family_planning", "Planification familiale discutée et proposée"],
    ["follow_up", "Suivi prévu et signes de danger expliqués à la mère et à l'accompagnant"]] },
];

// ---------------------------------------------------------------- E-MOTIVE
export const PPH_SIGNS = ["pouls > 100", "TA systolique < 90", "pâleur", "malaise ou confusion", "saignement rapide"];
export const PPH_STEPS: { key: string; label: string; col: "massage_at" | "oxytocic_at" | "txa_at" | "iv_at" | "exam_at"; detail?: string }[] = [
  { key: "massage", label: "Massage utérin", col: "massage_at" },
  { key: "oxytocic", label: "Ocytocique", col: "oxytocic_at", detail: "Médicament et dose (ex. ocytocine 10 UI IV lente)" },
  { key: "txa", label: "Acide tranexamique 1 g IV", col: "txa_at" },
  { key: "iv", label: "Perfusion (cristalloïdes)", col: "iv_at" },
  { key: "exam", label: "Examen (cause du saignement)", col: "exam_at", detail: "Atonie, déchirure, rétention placentaire, trouble de coagulation…" },
];
export const PPH_STATUS: Record<string, { label: string; tone: "danger" | "ok" | "warn" | "neutral" }> = {
  en_cours: { label: "Protocole en cours", tone: "danger" }, controlee: { label: "Saignement contrôlé", tone: "ok" },
  escaladee: { label: "Escaladé (traitement de 2e ligne)", tone: "warn" }, transferee: { label: "Transférée", tone: "warn" }, deces: { label: "Décès", tone: "neutral" },
};

// ---------------------------------------------------------------- Robson (OMS, 10 groupes)
export const ROBSON: Record<number, string> = {
  1: "Nullipares, singleton céphalique, ≥ 37 SA, travail spontané",
  2: "Nullipares, singleton céphalique, ≥ 37 SA, travail déclenché ou césarienne avant travail",
  3: "Multipares sans utérus cicatriciel, singleton céphalique, ≥ 37 SA, travail spontané",
  4: "Multipares sans utérus cicatriciel, singleton céphalique, ≥ 37 SA, déclenché ou césarienne avant travail",
  5: "Utérus cicatriciel, singleton céphalique, ≥ 37 SA",
  6: "Nullipares, siège",
  7: "Multipares, siège (y compris utérus cicatriciel)",
  8: "Grossesses multiples",
  9: "Présentation transverse ou oblique",
  10: "Singleton céphalique < 37 SA",
};
export const ONSET: Record<string, string> = { spontane: "Travail spontané", declenche: "Travail déclenché", cesarienne_avant_travail: "Césarienne avant travail" };
export const PRESENTATION: Record<string, string> = { cephalique: "Céphalique", siege: "Siège", transverse: "Transverse ou oblique" };

// ---------------------------------------------------------------- déclenchement
export const BISHOP_ITEMS: { key: string; label: string; options: string[] }[] = [
  { key: "dilation", label: "Dilatation", options: ["0 cm", "1-2 cm", "3-4 cm", "≥ 5 cm"] },
  { key: "effacement", label: "Effacement", options: ["0-30 %", "40-50 %", "60-70 %", "≥ 80 %"] },
  { key: "station", label: "Hauteur de la présentation", options: ["-3", "-2", "-1/0", "+1/+2"] },
  { key: "consistency", label: "Consistance", options: ["Ferme", "Moyenne", "Molle"] },
  { key: "position", label: "Position du col", options: ["Postérieur", "Intermédiaire", "Antérieur"] },
];
export const INDUCTION_METHOD: Record<string, string> = { misoprostol: "Misoprostol", ocytocine: "Ocytocine", sonde_foley: "Sonde de Foley", amniotomie: "Amniotomie", dinoprostone: "Dinoprostone" };
export const bishopReading = (s: number) => s >= 8 ? "Col favorable (≥ 8) : ocytocine ou amniotomie possibles" : s >= 6 ? "Col moyennement favorable" : "Col défavorable (≤ 5) : maturation cervicale d'abord (misoprostol ou sonde)";

// ---------------------------------------------------------------- MEOWS
export const meowsReading = (reds: number, yellows: number) => reds >= 1 || yellows >= 2
  ? { tone: "danger" as const, text: `${reds} rouge(s), ${yellows} jaune(s) : appeler le médecin` }
  : yellows === 1 ? { tone: "warn" as const, text: "1 jaune : surveillance rapprochée" } : { tone: "ok" as const, text: "Aucun signe d'alerte" };

// ---------------------------------------------------------------- suites de couches (OMS 2022)
export const POSTNATAL_CONTACTS: { key: string; label: string; days: number }[] = [
  { key: "h24", label: "Dans les 24 h", days: 1 }, { key: "j3", label: "Jour 3", days: 3 }, { key: "j7_14", label: "Jours 7 à 14", days: 14 }, { key: "s6", label: "6 semaines", days: 42 },
];
export const MOTHER_DANGER = ["saignement abondant", "fièvre", "céphalées ou troubles visuels", "convulsions", "douleur abdominale", "difficulté à respirer", "idées noires"];
export const BABY_DANGER = ["ne tète pas", "convulsions", "respiration rapide (≥ 60/min)", "tirage", "fièvre ≥ 37,5 °C", "hypothermie < 35,5 °C", "jaunisse des paumes et plantes", "cordon infecté", "léthargie"];
/** EPDS ≥ 13 : dépression post-natale probable ; 10 à 12 : à réévaluer (échelle d'Édimbourg). */
export const epdsReading = (s: number) => s >= 13 ? { tone: "danger" as const, text: "Dépression post-natale probable : orienter vers un soutien psychologique" } : s >= 10 ? { tone: "warn" as const, text: "À réévaluer dans 2 semaines" } : { tone: "ok" as const, text: "Pas de signe de dépression" };

// ---------------------------------------------------------------- néonatologie
// Poids pour l'âge OMS 0-13 semaines (kg) : médiane et -2 ET (garçons, filles).
export const WHO_WEIGHT: Record<"M" | "F", { median: number[]; minus2: number[] }> = {
  M: { median: [3.3, 3.5, 3.8, 4.1, 4.4, 4.7, 4.9, 5.2, 5.4, 5.6, 5.8, 6.0, 6.2, 6.4], minus2: [2.5, 2.6, 2.8, 3.1, 3.4, 3.6, 3.8, 4.1, 4.3, 4.5, 4.7, 4.9, 5.0, 5.2] },
  F: { median: [3.2, 3.3, 3.6, 3.8, 4.1, 4.3, 4.6, 4.8, 5.0, 5.2, 5.4, 5.5, 5.7, 5.8], minus2: [2.4, 2.5, 2.7, 2.9, 3.2, 3.4, 3.6, 3.8, 4.0, 4.1, 4.3, 4.5, 4.6, 4.8] },
};
/** Nomogramme de Bhutani (bilirubine totale, µmol/l) : percentiles 40, 75 et 95 selon l'âge en heures. */
const BHUTANI: [number, number, number, number][] = [[18, 68, 85, 120], [24, 77, 111, 137], [36, 111, 154, 188], [48, 137, 188, 222], [60, 154, 214, 248], [72, 171, 231, 274], [84, 179, 248, 282], [96, 188, 262, 291], [120, 188, 262, 291], [168, 188, 262, 291]];
export function bhutani(hours: number, bili: number) {
  const h = Math.max(18, Math.min(168, hours));
  const i = BHUTANI.findIndex((r) => r[0] >= h);
  const [h1, ...a] = BHUTANI[Math.max(0, i - 1)], [h2, ...b] = BHUTANI[i];
  const t = h2 === h1 ? 0 : (h - h1) / (h2 - h1);
  const [p40, p75, p95] = a.map((v, k) => v + (b[k] - v) * t);
  if (bili >= p95) return { zone: "haut", tone: "danger" as const, text: "Zone à haut risque (> 95e percentile) : photothérapie à discuter, contrôle rapproché" };
  if (bili >= p75) return { zone: "intermediaire_haut", tone: "warn" as const, text: "Zone intermédiaire haute : contrôle dans 24 h" };
  if (bili >= p40) return { zone: "intermediaire_bas", tone: "info" as const, text: "Zone intermédiaire basse" };
  return { zone: "bas", tone: "ok" as const, text: "Zone à bas risque" };
}
export const NB_FEEDING: Record<string, string> = { sein_exclusif: "Sein exclusif", mixte: "Mixte", lait_artificiel: "Lait artificiel", sonde: "Sonde gastrique", perfusion: "Perfusion" };
export function weightLoss(birth: number | null, now: number | null) {
  if (!birth || !now) return null;
  return Math.round(((birth - now) / birth) * 1000) / 10;
}
export const REVIEW_KIND: Record<string, string> = { deces_maternel: "Décès maternel", deces_neonatal: "Décès néonatal", mort_ne: "Mort-né" };
export const AVOIDABLE: Record<string, string> = { evitable: "Évitable", peut_etre: "Peut-être évitable", non: "Non évitable" };
