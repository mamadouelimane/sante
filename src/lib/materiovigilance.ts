export const CONSEQUENCE: Record<string, { label: string; tone: "neutral" | "info" | "warn" | "danger" }> = {
  aucune: { label: "Sans conséquence", tone: "neutral" }, sans_gravite: { label: "Conséquence sans gravité", tone: "info" }, grave: { label: "Grave", tone: "danger" }, deces: { label: "Décès", tone: "danger" },
};
export const MV_STATUS: Record<string, { label: string; tone: "neutral" | "info" | "warn" | "ok" }> = {
  declare: { label: "Déclaré", tone: "warn" }, en_analyse: { label: "En analyse", tone: "info" }, declare_autorite: { label: "Déclaré à l'autorité", tone: "ok" }, clos: { label: "Clos", tone: "neutral" },
};
export const VIGILANCE_VIEW = ["admin", "technique", "qualite", "direction"] as const;
