import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, Field, Input, LinkButton, Notice, PageHeader, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { ApprovalTrail } from "@/components/approval-trail";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr } from "@/lib/format";
import { ARCHIVISTS, ELIM_STATUS } from "@/lib/archives";
import { ArchivesNav } from "../../nav";
import { executeElimination } from "../../actions";

export const metadata = { title: "Bordereau d'élimination" };
const OK: Record<string, string> = { propose: "Liste soumise au circuit de validation.", executee: "Élimination exécutée : les pièces numérisées ont été effacées, la notice est conservée pour la traçabilité." };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await getStaff();
  const archivist = can(staff, ARCHIVISTS);
  const { id } = await params; const sp = await searchParams;
  const supabase = await createClient();
  const { data: e } = await supabase.from("archive_eliminations").select("*, creator:profiles!archive_eliminations_created_by_fkey(full_name), executor:profiles!archive_eliminations_executed_by_fkey(full_name)").eq("id", id).maybeSingle();
  if (!e) notFound();
  const { data: units } = await supabase.from("archive_elimination_units").select("unit:archive_units(id, number, title, date_from, date_to, retention_until, legal_hold, series:archive_series(code))").eq("elimination_id", id);
  const rows = ((units ?? []) as unknown as { unit: { id: string; number: string; title: string; date_from: string | null; date_to: string | null; retention_until: string | null; legal_hold: boolean; series: { code: string } | null } }[]).map((r) => r.unit).sort((a, b) => a.number.localeCompare(b.number));
  return (
    <>
      <PageHeader title={`Bordereau d'élimination ${e.number}`} subtitle={`Proposé par ${(e.creator as { full_name: string } | null)?.full_name ?? "—"} le ${dateTimeFr(e.created_at)}`}
        actions={e.status === "executee" ? <LinkButton variant="secondary" href={`/archives/eliminations/${id}/proces-verbal`}>Procès-verbal</LinkButton> : undefined} />
      <ArchivesNav current="/archives/eliminations" archivist={archivist} />
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="mb-4" data-elim-status={e.status}><Badge tone={ELIM_STATUS[e.status].tone}>{ELIM_STATUS[e.status].label}</Badge>
        {e.executed_at && <span className="ml-2 text-sm">le {dateTimeFr(e.executed_at)} par {(e.executor as { full_name: string } | null)?.full_name}</span>}</div>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Card title={`Unités (${rows.length})`}>
          <Table head={["Cote", "Intitulé", "Série", "Dates", "Échéance"]}>
            {rows.map((u) => <tr key={u.id}><Td><Link className="text-primary" href={`/archives/unites/${u.id}`}>{u.number}</Link></Td><Td className="text-sm">{u.title}{u.legal_hold && <Badge tone="danger">Gelée</Badge>}</Td><Td className="text-sm">{u.series?.code}</Td>
              <Td className="whitespace-nowrap text-sm">{u.date_from?.slice(0, 4) ?? "—"}–{u.date_to?.slice(0, 4) ?? ""}</Td><Td className="text-sm">{u.retention_until ? dateFr(u.retention_until) : "—"}</Td></tr>)}
          </Table>
          {e.note && <p className="mt-3 text-sm"><span className="text-muted">Observations : </span>{e.note}</p>}
        </Card>
        <div className="flex flex-col gap-4">
          <Card title="Autorisation"><ApprovalTrail type="elimination_archives" id={id} /></Card>
          {archivist && e.status === "autorisee" && (
            <Card title="Exécution">
              <form action={executeElimination.bind(null, id)} className="flex flex-col gap-2" data-elim-execute>
                <Field label="Mode de destruction effectif"><Input name="method" defaultValue={e.method ?? ""} /></Field>
                <p className="text-xs text-muted">Les pièces numérisées seront effacées définitivement ; seules les notices descriptives restent, pour prouver la destruction.</p>
                <Submit variant="danger">Confirmer la destruction</Submit>
              </form>
            </Card>)}
        </div>
      </div>
    </>
  );
}
