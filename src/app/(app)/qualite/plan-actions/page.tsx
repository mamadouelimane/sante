import Link from "next/link";
import { Badge, Button, PageHeader, Notice, Table, Td } from "@/components/ui";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, todayISO } from "@/lib/format";
import { QUALITY_VIEW } from "@/lib/types";
import { ACTION_STATUS } from "@/lib/quality";
import { QualityNav } from "../nav";
import { updateAction } from "../actions";

export const metadata = { title: "Plan d'actions qualité" };
type A = { id: string; title: string; due_date: string | null; status: string; evaluation: string | null; owner_id: string | null; owner: { full_name: string } | null; incident: { id: string; number: string } | null; audit: { id: string; number: string } | null; cert: { campaign_id: string } | null };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await getStaff();
  const sp = await searchParams;
  const full = can(staff, QUALITY_VIEW);
  const supabase = await createClient();
  let q = supabase.from("corrective_actions").select("id, title, due_date, status, evaluation, owner_id, owner:profiles!corrective_actions_owner_id_fkey(full_name), incident:incidents(id, number), audit:audits(id, number), cert:cert_assessments(campaign_id)").order("due_date", { nullsFirst: false }).limit(500);
  if (!full) q = q.eq("owner_id", staff.id);
  if (!sp.tout) q = q.in("status", ["a_faire", "en_cours"]);
  const { data } = await q;
  const t = todayISO();
  return (
    <>
      <PageHeader title={full ? "Plan d'actions" : "Mes actions qualité"} subtitle={sp.tout ? "Toutes les actions" : "Actions ouvertes"} />
      <QualityNav current="/qualite/plan-actions" full={full} />
      {sp.ok && <Notice tone="ok">Action mise à jour.</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <p className="mb-3 text-sm"><Link className="text-primary" href={sp.tout ? "?" : "?tout=1"}>{sp.tout ? "Voir les actions ouvertes" : "Voir aussi les actions terminées"}</Link></p>
      <Table head={["Action", "Origine", "Responsable", "Échéance", "État", ""]} empty="Aucune action.">
        {((data ?? []) as unknown as A[]).map((a) => (
          <tr key={a.id} data-action={a.title}>
            <Td>{a.title}</Td>
            <Td>{a.incident ? <Link className="text-primary" href={`/qualite/evenements/${a.incident.id}`}>{a.incident.number}</Link> : a.audit ? <Link className="text-primary" href={`/qualite/audits/${a.audit.id}`}>{a.audit.number}</Link> : a.cert ? <Link className="text-primary" href={`/qualite/certification/${a.cert.campaign_id}`}>Certification</Link> : "—"}</Td>
            <Td className="text-sm">{a.owner?.full_name ?? "—"}</Td>
            <Td className={a.due_date && a.due_date < t && ["a_faire", "en_cours"].includes(a.status) ? "font-semibold text-danger" : ""}>{a.due_date ? dateFr(a.due_date) : "—"}</Td>
            <Td><Badge tone={ACTION_STATUS[a.status].tone}>{ACTION_STATUS[a.status].label}</Badge></Td>
            <Td><form action={updateAction.bind(null, a.id, "/qualite/plan-actions")} className="flex gap-1">
              <select name="status" defaultValue={a.status} className="rounded border border-line px-2 py-1 text-sm">{Object.entries(ACTION_STATUS).map(([k, s]) => <option key={k} value={k}>{s.label}</option>)}</select>
              <input name="evaluation" defaultValue={a.evaluation ?? ""} placeholder="Évaluation" className="w-32 rounded border border-line px-2 py-1 text-sm" />
              <Button variant="secondary" data-update-action>OK</Button></form></Td>
          </tr>))}
      </Table>
    </>
  );
}
