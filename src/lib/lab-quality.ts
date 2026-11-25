// Laboratoire : tubes, non-conformités, statuts (ISO 15189:2022).
export const TUBE: Record<string, string> = { sec: "Tube sec (rouge)", edta: "EDTA (violet)", citrate: "Citrate (bleu)", heparine: "Héparine (vert)", fluorure: "Fluorure (gris)",
  urine: "Flacon d'urine", selles: "Pot de selles", lcr: "Tube de LCR", ecouvillon: "Écouvillon", sang_total: "Sang total", autre: "Autre" };
export const SPECIMEN_STATUS: Record<string, { label: string; tone: "neutral" | "info" | "ok" | "danger" | "warn" }> = {
  a_prelever: { label: "À prélever", tone: "warn" }, preleve: { label: "Prélevé", tone: "info" }, recu: { label: "Reçu", tone: "ok" }, rejete: { label: "Refusé", tone: "danger" },
  analyse: { label: "Analysé", tone: "ok" }, conserve: { label: "Conservé", tone: "neutral" }, detruit: { label: "Éliminé", tone: "neutral" },
};
export const REJECTION: Record<string, string> = { hemolyse: "Hémolysé", coagule: "Coagulé", mal_identifie: "Mal identifié", volume_insuffisant: "Volume insuffisant",
  tube_inadapte: "Tube inadapté", delai_depasse: "Délai d'acheminement dépassé", non_recu: "Non reçu", autre: "Autre" };

export const PATH_STATUS: Record<string, { label: string; tone: "warn" | "info" | "ok" | "neutral" }> = { recu: { label: "Reçu", tone: "warn" }, macroscopie: { label: "Macroscopie faite", tone: "info" }, microscopie: { label: "Lecture faite", tone: "info" }, valide: { label: "Validé", tone: "ok" } };
