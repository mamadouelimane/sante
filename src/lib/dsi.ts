export const DSI_AREAS = {
  incident: "Incidents et demandes",
  asset: "Parc et infrastructure",
  application: "Applications et interfaces",
  change: "Changements et déploiements",
  backup: "Sauvegardes et reprise",
  access: "Accès privilégiés",
  on_call: "Astreintes",
  audit: "Sécurité et audit",
} as const;

export type DsiArea = keyof typeof DSI_AREAS;
export const DSI_STATUS = { open: "Ouvert", approved: "Approuvé", closed: "Clôturé" } as const;
export const DSI_APPROVAL_AREAS: readonly DsiArea[] = ["change", "backup", "access"];
