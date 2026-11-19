/** Antibiotiques à usage systémique (ATC J01) et classification AWaRe de l'OMS (2023).
 *  Accès : premier choix, à privilégier ; Surveillance : risque de résistance plus élevé ; Réserve : dernier recours.
 *  Objectif de l'OMS : au moins 60 % des antibiotiques consommés dans le groupe Accès. */
export const isAntibiotic = (atc: string | null | undefined) => !!atc && atc.startsWith("J01");

const ACCESS = ["J01CA01", "J01CA04", "J01CE01", "J01CE02", "J01CE08", "J01CF02", "J01CR02", "J01EE01", "J01GB03", "J01AA02", "J01XD01", "J01XE01", "J01DB01", "J01FF01", "J01BA01"];
const RESERVE = ["J01XB01", "J01XX08", "J01DI02", "J01DH51", "J01XX01", "J01DD52"];
export type Aware = "acces" | "surveillance" | "reserve";

export function aware(atc: string | null | undefined): Aware | null {
  if (!isAntibiotic(atc)) return null;
  if (ACCESS.includes(atc!)) return "acces";
  if (RESERVE.includes(atc!)) return "reserve";
  return "surveillance";
}

export const AWARE: Record<Aware, { label: string; tone: "ok" | "warn" | "danger"; hint: string }> = {
  acces: { label: "Accès", tone: "ok", hint: "Antibiotique de premier choix" },
  surveillance: { label: "Surveillance", tone: "warn", hint: "Risque de résistance : réserver aux indications précises" },
  reserve: { label: "Réserve", tone: "danger", hint: "Dernier recours : infection multirésistante documentée" },
};

/** Indications fréquentes proposées à la saisie (texte libre accepté). */
export const INDICATIONS = ["Infection respiratoire basse", "Angine bactérienne", "Otite moyenne aiguë", "Infection urinaire", "Pyélonéphrite", "Infection cutanée",
  "Sepsis", "Méningite", "Fièvre typhoïde", "Infection intra-abdominale", "Antibioprophylaxie chirurgicale", "Infection du post-partum", "Plaie souillée"];
