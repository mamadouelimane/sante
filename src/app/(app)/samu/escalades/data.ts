export type Escalation = {
  incident_id: string; call_id: string; call_number: number; kind: "gps" | "retard"; escalated_at: string; received_at: string | null;
  resolved_at: string | null; handled_at: string | null; handled_by: string | null; closed_at: string | null;
  closed_by: string | null; closure_reason: string | null; may_manage: boolean;
};
export const escalationLabel = (kind: Escalation["kind"]) => kind === "gps" ? "Signal GPS perdu" : "Arrivée estimée dépassée";
export const escalationTeam = (value: string | undefined) => value === "urgences" ? "urgences" : "samu";
