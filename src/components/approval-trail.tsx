import { Badge } from "@/components/ui";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr } from "@/lib/format";
import { APPROVAL_STATUS } from "@/lib/store";
import { ROLE_LABEL } from "@/lib/labels";

/** Étapes du circuit de validation d'un objet (demande, commande, document). */
export async function ApprovalTrail({ type, id }: { type: string; id: string }) {
  const supabase = await createClient();
  const { data } = await supabase.from("approvals").select("id, position, label, status, approver_role, comment, decided_at, approver:profiles!approvals_approver_id_fkey(full_name), decider:profiles!approvals_decided_by_fkey(full_name)")
    .eq("object_type", type).eq("object_id", id).neq("status", "annule").order("created_at").order("position");
  const steps = (data ?? []) as unknown as { id: string; position: number; label: string; status: string; approver_role: string | null; comment: string | null; decided_at: string | null; approver: { full_name: string } | null; decider: { full_name: string } | null }[];
  if (!steps.length) return <p className="text-sm text-muted" data-approval-trail="aucun">Pas de circuit de validation : validation directe.</p>;
  return (
    <ol className="space-y-3" data-approval-trail>
      {steps.map((s) => (
        <li key={s.id} className="flex gap-3" data-approval-step={s.status}>
          <span className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${s.status === "approuve" ? "bg-ok text-white" : s.status === "rejete" ? "bg-danger text-white" : "bg-line text-ink-2"}`}>{s.position}</span>
          <div className="text-sm">
            <div className="font-semibold">{s.label} <Badge tone={APPROVAL_STATUS[s.status].tone}>{APPROVAL_STATUS[s.status].label}</Badge></div>
            <div className="text-xs text-muted">{s.decider ? `${s.decider.full_name} · ${dateTimeFr(s.decided_at)}` : s.approver?.full_name ?? (s.approver_role ? ROLE_LABEL[s.approver_role as keyof typeof ROLE_LABEL] : "")}</div>
            {s.comment && <div className="mt-1 text-xs italic">« {s.comment} »</div>}
          </div>
        </li>))}
    </ol>
  );
}
