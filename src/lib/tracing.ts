import { PROGRAM } from "./programs";
import { FP_METHOD } from "./fp";

export const TRACE_SOURCE: Record<string, string> = { programme: "Programme", planification: "Planification familiale", rendez_vous: "Rendez-vous manqué" };
export const TRACE_METHOD: Record<string, string> = { appel: "Appel téléphonique", sms: "SMS", visite_domicile: "Visite à domicile" };
export const TRACE_OUTCOME: Record<string, { label: string; tone: "ok" | "warn" | "danger" | "neutral" | "info"; final?: boolean }> = {
  joint_revient: { label: "Joint, va revenir", tone: "ok" },
  rdv_pris: { label: "Rendez-vous pris", tone: "ok" },
  injoignable: { label: "Injoignable", tone: "warn" },
  absent_domicile: { label: "Absent au domicile", tone: "warn" },
  adresse_introuvable: { label: "Adresse introuvable", tone: "warn" },
  refus: { label: "Refuse de revenir", tone: "danger", final: true },
  decede: { label: "Décédé (signalé)", tone: "neutral", final: true },
  demenage: { label: "A déménagé", tone: "neutral", final: true },
  transfere: { label: "Suivi ailleurs (transfert)", tone: "info", final: true },
  autre: { label: "Autre", tone: "neutral" },
};
/** Statut de l'inscription au programme quand la relance constate une sortie définitive. */
export const CLOSE_ENROLLMENT: Record<string, string> = { decede: "decede", transfere: "transfere", refus: "arret", demenage: "perdu_de_vue" };

export function traceLabel(source: string, label: string) {
  if (source === "planification") { const m = label.split(" — ")[1] ?? ""; return `Planification familiale${FP_METHOD[m] ? ` — ${FP_METHOD[m].label}` : ""}`; }
  if (source !== "programme") return label;
  const [code, ...rest] = label.split(" ");
  return `${PROGRAM[code]?.label ?? code}${rest.length ? ` ${rest.join(" ")}` : ""}`;
}
