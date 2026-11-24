// Réanimation : alertes calculées sur la feuille de surveillance.
export type IcuObs = { observed_at: string; gcs_e: number | null; gcs_v: number | null; gcs_m: number | null; rass: number | null; sys: number | null; dia: number | null;
  hr: number | null; spo2: number | null; temp: number | null; rr: number | null; vent_mode: string | null; fio2: number | null; peep: number | null; glycemia: number | null;
  intake_ml: number | null; output_ml: number | null; urine_ml: number | null };
export const VENT: Record<string, string> = { aucune: "Air ambiant", o2_lunettes: "O₂ lunettes", o2_masque: "O₂ masque", vni: "VNI", vc: "Ventilation contrôlée", vpc: "Ventilation en pression", vs_ai: "Aide inspiratoire" };
export const gcs = (o: IcuObs) => (o.gcs_e && o.gcs_v && o.gcs_m ? o.gcs_e + o.gcs_v + o.gcs_m : null);
export const map = (o: IcuObs) => (o.sys && o.dia ? Math.round((o.sys + 2 * o.dia) / 3) : null);

export function icuAssess(obs: IcuObs[], weightKg: number | null, now = Date.now()) {
  const alerts: { level: "danger" | "warn"; text: string }[] = [];
  const last = <K extends keyof IcuObs>(k: K) => [...obs].reverse().find((o) => o[k] !== null);
  const g = [...obs].reverse().find((o) => gcs(o) !== null);
  if (g && gcs(g)! <= 8) alerts.push({ level: "danger", text: `Glasgow à ${gcs(g)} : protection des voies aériennes à discuter.` });
  const bp = last("sys");
  if (bp && map(bp)! < 65) alerts.push({ level: "danger", text: `Pression artérielle moyenne à ${map(bp)} mmHg (objectif ≥ 65) : remplissage ou vasopresseurs selon protocole.` });
  const s = last("spo2");
  if (s && s.spo2! < 90) alerts.push({ level: "danger", text: `SpO₂ à ${s.spo2} %.` });
  const gl = last("glycemia");
  if (gl && gl.glycemia! < 0.7) alerts.push({ level: "danger", text: `Hypoglycémie : ${String(gl.glycemia).replace(".", ",")} g/l.` });
  else if (gl && gl.glycemia! > 2.5) alerts.push({ level: "warn", text: `Hyperglycémie : ${String(gl.glycemia).replace(".", ",")} g/l.` });
  const t = last("temp");
  if (t && t.temp! >= 38.5) alerts.push({ level: "warn", text: `Fièvre à ${String(t.temp).replace(".", ",")} °C : bilan infectieux.` });
  const h6 = obs.filter((o) => now - new Date(o.observed_at).getTime() <= 6 * 3600e3 && o.urine_ml !== null);
  const urine6 = h6.reduce((x, o) => x + (o.urine_ml ?? 0), 0);
  if (weightKg && h6.length >= 3 && urine6 < 0.5 * weightKg * 6) alerts.push({ level: "danger", text: `Oligurie : ${urine6} ml en 6 h (moins de 0,5 ml/kg/h pour ${weightKg} kg).` });
  const d24 = obs.filter((o) => now - new Date(o.observed_at).getTime() <= 24 * 3600e3);
  const intake = d24.reduce((x, o) => x + (o.intake_ml ?? 0), 0), out = d24.reduce((x, o) => x + (o.output_ml ?? 0) + (o.urine_ml ?? 0), 0);
  return { alerts, balance24: { intake, out, net: intake - out } };
}
