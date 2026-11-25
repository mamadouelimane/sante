import type { Staff } from "@/lib/types";

export type PendingApproval = { id: string; object_type: string; object_id: string; object_label: string | null; link: string | null; amount: number; position: number; label: string; status: string; created_at: string; approver_id: string | null; approver_role: string | null };

/** Étapes en cours (la première non validée de chaque objet) qui reviennent à cette personne. */
export async function myPendingApprovals(supabase: { from: (t: string) => any }, staff: Staff): Promise<PendingApproval[]> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const { data } = await supabase.from("approvals").select("*").eq("status", "en_attente").order("created_at").limit(500);
  const all = (data ?? []) as PendingApproval[];
  const first = new Map<string, number>();
  for (const a of all) { const k = `${a.object_type}:${a.object_id}`; first.set(k, Math.min(first.get(k) ?? 99, a.position)); }
  const roles: string[] = [staff.role, ...(staff.extra_roles ?? [])];
  return all.filter((a) => first.get(`${a.object_type}:${a.object_id}`) === a.position
    && (staff.role === "admin" || a.approver_id === staff.id || (a.approver_id === null && a.approver_role !== null && roles.includes(a.approver_role))));
}
