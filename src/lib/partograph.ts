// Calculs du partogramme (OMS, partogramme modifié) : ligne d'alerte (1 cm/h à partir de la première mesure ≥ 4 cm),
// ligne d'action (4 h plus loin), alertes fœtales et maternelles, mesures en retard.
export type Obs = {
  observed_at: string; fhr: number | null; liquor: string | null; moulding: number | null; cervix_cm: number | null; descent_fifths: number | null;
  contractions_10min: number | null; contraction_secs: number | null; oxytocin_drops: number | null; maternal_pulse: number | null;
  bp_sys: number | null; bp_dia: number | null; temp: number | null; urine_protein: string | null; urine_acetone: string | null;
};
export type PAlert = { level: "danger" | "warn"; text: string };
export const LIQUOR: Record<string, string> = { I: "Poche intacte", C: "Liquide clair", M: "Liquide méconial", B: "Liquide sanglant", A: "Liquide absent" };
const H = 3600e3;
const hm = (ms: number) => { const m = Math.round(ms / 60e3); return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}` : `${m} min`; };

export function activePhase(obs: Obs[]) {
  const first = obs.find((o) => o.cervix_cm !== null && o.cervix_cm >= 4);
  return first ? { t0: new Date(first.observed_at).getTime(), c0: Number(first.cervix_cm) } : null;
}
/** Dilatation attendue sur la ligne d'alerte (ou d'action, décalée de 4 h) à l'instant t. */
export const lineAt = (ap: { t0: number; c0: number }, t: number, shiftH = 0) => Math.min(10, ap.c0 + (t - ap.t0 - shiftH * H) / H);

export function assess(obs: Obs[], membranesAt: string | null, now = Date.now()): { alerts: PAlert[]; due: string[] } {
  const alerts: PAlert[] = [], due: string[] = [];
  const last = <K extends keyof Obs>(k: K) => [...obs].reverse().find((o) => o[k] !== null && o[k] !== undefined);
  const ap = activePhase(obs);
  const c = last("cervix_cm");
  if (ap && c && Number(c.cervix_cm) < 10) {
    const t = new Date(c.observed_at).getTime();
    if (Number(c.cervix_cm) < lineAt(ap, t, 4) - 0.01) alerts.push({ level: "danger", text: `Ligne d'action franchie (${c.cervix_cm} cm) : décision médicale immédiate (réévaluation, ocytocine, césarienne ou transfert).` });
    else if (Number(c.cervix_cm) < lineAt(ap, t) - 0.01) alerts.push({ level: "warn", text: `Dilatation à droite de la ligne d'alerte (${c.cervix_cm} cm) : travail lent, prévenir le médecin et préparer une éventuelle référence.` });
  }
  const f = last("fhr");
  if (f && (f.fhr! < 110 || f.fhr! > 160)) alerts.push({ level: "danger", text: `Rythme cardiaque fœtal anormal : ${f.fhr} bpm (normal 110 à 160).` });
  const lq = last("liquor");
  if (lq?.liquor === "M") alerts.push({ level: "warn", text: "Liquide méconial : surveillance fœtale rapprochée, préparer la réanimation du nouveau-né." });
  if (lq?.liquor === "B") alerts.push({ level: "danger", text: "Liquide sanglant : rechercher un hématome rétroplacentaire ou un placenta prævia." });
  const mo = last("moulding");
  if (mo?.moulding === 3) alerts.push({ level: "danger", text: "Modelage +++ : disproportion fœto-pelvienne possible." });
  const ct = last("contractions_10min");
  if (ct && ct.contractions_10min! > 5) alerts.push({ level: "danger", text: `Hypercinésie : ${ct.contractions_10min} contractions en 10 minutes${ct.oxytocin_drops ? " sous ocytocine — réduire ou arrêter la perfusion" : ""}.` });
  if (ct && ap && ct.contractions_10min! < 2) alerts.push({ level: "warn", text: `Contractions insuffisantes en phase active (${ct.contractions_10min} en 10 minutes).` });
  const bp = last("bp_sys");
  if (bp && (bp.bp_sys! >= 160 || bp.bp_dia! >= 110)) alerts.push({ level: "danger", text: `Tension sévèrement élevée (${bp.bp_sys}/${bp.bp_dia}) : risque d'éclampsie, protocole sulfate de magnésium.` });
  else if (bp && (bp.bp_sys! >= 140 || bp.bp_dia! >= 90)) alerts.push({ level: "warn", text: `Tension élevée (${bp.bp_sys}/${bp.bp_dia}) : rechercher une protéinurie.` });
  const pu = last("maternal_pulse");
  if (pu && pu.maternal_pulse! > 120) alerts.push({ level: "danger", text: `Pouls maternel à ${pu.maternal_pulse} : rechercher une hémorragie ou une infection.` });
  else if (pu && pu.maternal_pulse! > 100) alerts.push({ level: "warn", text: `Pouls maternel à ${pu.maternal_pulse}.` });
  const te = last("temp");
  if (te && te.temp! >= 38) alerts.push({ level: te.temp! >= 39 ? "danger" : "warn", text: `Fièvre maternelle ${String(te.temp).replace(".", ",")} °C : rechercher une chorioamniotite.` });
  const pr = last("urine_protein");
  if (pr && ["++", "+++"].includes(pr.urine_protein!) && bp && bp.bp_sys! >= 140) alerts.push({ level: "danger", text: "Protéinurie avec hypertension : pré-éclampsie probable." });
  if (membranesAt && now - new Date(membranesAt).getTime() > 18 * H) alerts.push({ level: "warn", text: `Membranes rompues depuis plus de 18 h (${hm(now - new Date(membranesAt).getTime())}) : risque infectieux, antibiothérapie selon protocole.` });
  // mesures attendues (OMS) : BCF, contractions et pouls toutes les 30 min ; col et tension toutes les 4 h ; température toutes les 2 h
  const late = (k: keyof Obs, everyMin: number, label: string) => {
    const o = last(k);
    const since = o ? now - new Date(o.observed_at).getTime() : Infinity;
    if (since > everyMin * 60e3) due.push(o ? `${label} : dernière mesure il y a ${hm(since)} (toutes les ${everyMin >= 60 ? `${everyMin / 60} h` : `${everyMin} min`})` : `${label} : aucune mesure`);
  };
  late("fhr", 30, "Bruits du cœur fœtal"); late("contractions_10min", 30, "Contractions"); late("maternal_pulse", 30, "Pouls maternel");
  late("cervix_cm", 240, "Toucher vaginal"); late("bp_sys", 240, "Tension artérielle"); late("temp", 120, "Température");
  return { alerts, due };
}
