export const POLES = ["Urgences et soins critiques", "Médecine", "Chirurgie", "Mère et enfant", "Plateau médico-technique", "Rééducation et soins de support", "Santé publique", "Soutien et logistique", "Administration"] as const;
export const DEPT_KIND: Record<string, string> = {
  clinique: "Service clinique", chirurgie: "Service chirurgical", mere_enfant: "Mère et enfant", critique: "Soins critiques",
  medico_technique: "Médico-technique", ambulatoire: "Ambulatoire", soutien: "Soutien", administration: "Administration",
};
export type Fin = { department_id: string | null; billed: number; payer_part: number; patient_part: number; collected: number; lines: number; maintenance_cost: number };
export type Act = { department_id: string | null; consultations: number; admissions: number; beds: number; occupied: number };
export function monthRange(d = new Date()) {
  const from = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)).toISOString().slice(0, 10);
  return { du: from, au: new Date().toISOString().slice(0, 10) };
}
