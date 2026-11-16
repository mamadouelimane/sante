// Règles de suivi de la grossesse selon le modèle OMS 2016 (8 contacts prénatals).

export const ANC_SCHEDULE = [12, 20, 26, 30, 34, 36, 38, 40];

export function gaWeeks(lmp: string, at: string | Date = new Date()) {
  const d = (new Date(at).getTime() - new Date(`${lmp}T00:00:00Z`).getTime()) / 86_400_000;
  return { weeks: Math.floor(d / 7), days: Math.floor(d % 7) };
}

export function eddFrom(lmp: string) {
  const d = new Date(`${lmp}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 280);
  return d.toISOString().slice(0, 10);
}

/** Prochain contact recommandé après une semaine d'aménorrhée donnée */
export function nextContactWeek(ga: number) {
  return ANC_SCHEDULE.find((w) => w > ga) ?? null;
}

export type Anc = { ga_weeks?: number | null; sys?: number | null; dia?: number | null; proteinuria?: string | null; hb?: number | null; fetal_hr?: number | null;
  edema?: boolean; danger_signs?: string[] | null; hiv_test?: string | null; syphilis_test?: string | null; fundal_height?: number | null };

export function ancAlerts(v: Anc): { level: "danger" | "warn"; text: string }[] {
  const out: { level: "danger" | "warn"; text: string }[] = [];
  const hta = (v.sys ?? 0) >= 140 || (v.dia ?? 0) >= 90;
  const prot = v.proteinuria && !["negative", "traces"].includes(v.proteinuria);
  if ((v.sys ?? 0) >= 160 || (v.dia ?? 0) >= 110) out.push({ level: "danger", text: "HTA sévère (≥ 160/110) : référer en urgence, sulfate de magnésium selon le protocole." });
  else if (hta && prot && (v.ga_weeks ?? 0) >= 20) out.push({ level: "danger", text: "Suspicion de prééclampsie (HTA + protéinurie après 20 SA) : référer." });
  else if (hta) out.push({ level: "warn", text: "Tension élevée (≥ 140/90) : contrôle rapproché, rechercher une protéinurie." });
  if (v.hb !== null && v.hb !== undefined) {
    if (v.hb < 7) out.push({ level: "danger", text: `Anémie sévère (Hb ${v.hb} g/dl) : référer.` });
    else if (v.hb < 11) out.push({ level: "warn", text: `Anémie (Hb ${v.hb} g/dl) : renforcer fer et acide folique.` });
  }
  if (v.fetal_hr && (v.fetal_hr < 110 || v.fetal_hr > 160)) out.push({ level: "danger", text: `Rythme cardiaque fœtal anormal (${v.fetal_hr}/min).` });
  if ((v.ga_weeks ?? 0) >= 41) out.push({ level: "warn", text: "Terme dépassé (≥ 41 SA) : programmer la prise en charge." });
  if (v.syphilis_test === "positif") out.push({ level: "danger", text: "Syphilis positive : traiter la mère (benzathine-pénicilline) et le partenaire." });
  if (v.hiv_test === "positif") out.push({ level: "danger", text: "VIH positif : traitement antirétroviral et prévention de la transmission mère-enfant." });
  for (const s of v.danger_signs ?? []) out.push({ level: "danger", text: `Signe de danger : ${s}.` });
  return out;
}

export const DANGER_SIGNS = ["saignement vaginal", "convulsions", "céphalées sévères ou troubles visuels", "fièvre", "perte de liquide", "diminution des mouvements fœtaux", "douleurs abdominales intenses"];

export function deliveryAlerts(d: { blood_loss_ml?: number | null; mode?: string }, babies: { weight_g?: number | null; apgar5?: number | null; alive?: boolean }[]) {
  const out: string[] = [];
  if ((d.blood_loss_ml ?? 0) >= 1000) out.push("Hémorragie du post-partum sévère (≥ 1 000 ml)");
  else if ((d.blood_loss_ml ?? 0) >= 500) out.push("Hémorragie du post-partum (≥ 500 ml)");
  babies.forEach((b, i) => {
    if (b.alive === false) out.push(`Enfant ${i + 1} : mort-né`);
    if (b.weight_g && b.weight_g < 2500) out.push(`Enfant ${i + 1} : faible poids de naissance (${b.weight_g} g) — méthode kangourou`);
    if (b.apgar5 !== null && b.apgar5 !== undefined && b.apgar5 < 7) out.push(`Enfant ${i + 1} : Apgar à 5 min inférieur à 7`);
  });
  return out;
}

export const DELIVERY_MODE: Record<string, string> = { voie_basse: "Voie basse", ventouse_forceps: "Ventouse ou forceps", cesarienne: "Césarienne" };
