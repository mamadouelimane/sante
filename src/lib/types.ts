export type Role = "admin" | "medecin" | "infirmier" | "accueil" | "labo" | "caisse" | "pharmacie" | "direction" | "imagerie" | "technique" | "comptable" | "rh" | "achats" | "qualite" | "secretariat" | "communication" | "archives";
export const ALL_ROLES: Role[] = ["admin", "medecin", "infirmier", "accueil", "labo", "caisse", "pharmacie", "direction", "imagerie", "technique", "comptable", "rh", "achats", "qualite", "secretariat", "communication", "archives"];
export const TECH: Role[] = ["admin", "technique"];
export const ACCOUNTING: Role[] = ["admin", "comptable"];
export const HR: Role[] = ["admin", "rh"];
export const HR_VIEW: Role[] = ["admin", "rh", "direction", "comptable"];
export const PURCHASING: Role[] = ["admin", "achats"];
export const PURCHASING_VIEW: Role[] = ["admin", "achats", "direction", "comptable", "pharmacie", "technique"];
export const QUALITY: Role[] = ["admin", "qualite"];
export const QUALITY_VIEW: Role[] = ["admin", "qualite", "direction"];
export const ACCOUNTING_VIEW: Role[] = ["admin", "comptable", "direction"];
export const IMAGING_ROLES: Role[] = ["admin", "medecin", "infirmier", "imagerie"];

export type Staff = {
  id: string;
  clinic_id: string;
  full_name: string;
  email: string | null;
  role: Role;
  extra_roles?: Role[];
  workspaces?: string[];
  ui_style?: "gravity" | "expanse" | "epic" | null;
  department_id?: string | null;
  clinic: { id: string; name: string; address: string | null; phone: string | null; email: string | null; logo_url: string | null; require_mfa?: boolean; idle_minutes?: number; is_demo?: boolean; suspended_at?: string | null;
    ui_style?: "gravity" | "expanse" | "epic"; scope_mode?: "aucun" | "avertir" | "bloquer"; scope_since?: string; ux_measure?: boolean };
};

export type LabParam = { name: string; unit?: string; min?: number | null; max?: number | null; crit_min?: number | null; crit_max?: number | null; loinc?: string | null };

export const CLINICAL: Role[] = ["admin", "medecin", "infirmier"];
export const LAB_ROLES: Role[] = ["admin", "medecin", "infirmier", "labo"];
export const BILLING: Role[] = ["admin", "accueil", "caisse"];
export const FRONT: Role[] = ["admin", "medecin", "infirmier", "accueil"];

export const WARD_ROLES: Role[] = ["admin", "medecin", "infirmier", "accueil"];
export const ER_ROLES: Role[] = ["admin", "medecin", "infirmier", "accueil"];
export const VIEW_ALL: Role[] = ["admin", "direction"];
