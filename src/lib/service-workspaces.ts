import type { WorkspaceKey } from "./workspaces";

const workspacesByCode: Record<string, WorkspaceKey> = {
  URG: "urgences", URP: "urgences", REA: "hospitalisation", USIC: "hospitalisation",
  ANE: "bloc", BLOC: "bloc", GYN: "hospitalisation", NEO: "hospitalisation",
  LAB: "laboratoire", ANP: "laboratoire", BTS: "laboratoire", IMG: "imagerie",
  PHA: "pharmacie", STE: "support", HYG: "support", SOC: "support", MOR: "support",
  AMB: "urgences", TEC: "support", RES: "support", BLA: "support", INF: "support",
  DIR: "direction", FIN: "finances", ADM: "accueil", GRH: "rh", QUA: "support",
};

export const workspaceForDepartment = (code?: string | null, kind?: string | null): WorkspaceKey =>
  (code && workspacesByCode[code]) || (kind === "soutien" ? "support" : kind === "administration" ? "direction" : "consultation");
