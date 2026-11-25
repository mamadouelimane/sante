import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, Field, Input, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr } from "@/lib/format";
import { ARCHIVISTS } from "@/lib/archives";
import { PrintButton } from "@/components/print-button";
import { ArchivesNav } from "../../nav";
import { decideTransfer } from "../../actions";

export const metadata = { title: "Bordereau de versement" };
const OK: Record<string, string> = { propose: "Versement proposé : le service des archives est prévenu.", accepte: "Versement accepté : les unités sont aux archives.", refuse: "Versement refusé." };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await getStaff();
  const archivist = can(staff, ARCHIVISTS);
  const { id } = await params; const sp = await searchParams;
  const supabase = await createClient();
  const { data: t } = await supabase.from("archive_transfers").select("*, department:departments(name), requester:profiles!archive_transfers_requested_by_fkey(full_name), decider:profiles!archive_transfers_decided_by_fkey(full_name)").eq("id", id).maybeSingle();
  if (!t) notFound();
  const [{ data: units }, { data: locs }] = await Promise.all([
    supabase.from("archive_units").select("id, number, title, date_from, date_to, box, retention_until, series:archive_series(code)").eq("transfer_id", id).order("number"),
    archivist ? supabase.from("archive_locations").select("id, code, label").eq("active", true).order("code") : Promise.resolve({ data: [] }),
  ]);
  return (
    <>
      <PageHeader title={`Bordereau de versement ${t.number}`} subtitle={`${(t.department as { name: string }).name} · proposé par ${(t.requester as { full_name: string } | null)?.full_name ?? "—"} le ${dateTimeFr(t.created_at)}`} actions={<PrintButton />} />
      <ArchivesNav current="/archives/versements" archivist={archivist} />
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="mb-4" data-transfer-status={t.status}><Badge tone={t.status === "accepte" ? "ok" : t.status === "refuse" ? "danger" : "warn"}>{t.status === "accepte" ? `Accepté le ${dateFr(t.decided_at)} par ${(t.decider as { full_name: string } | null)?.full_name}` : t.status === "refuse" ? "Refusé" : "À traiter"}</Badge>
        {t.decision_note && <span className="ml-2 text-sm italic">« {t.decision_note} »</span>}</div>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Card title={`Unités versées (${(units ?? []).length})`}>
          <Table head={["Cote", "Intitulé", "Série", "Dates", "Boîte", "Échéance"]}>
            {((units ?? []) as unknown as { id: string; number: string; title: string; date_from: string | null; date_to: string | null; box: string | null; retention_until: string | null; series: { code: string } | null }[]).map((u) => (
              <tr key={u.id}><Td><Link className="text-primary" href={`/archives/unites/${u.id}`}>{u.number}</Link></Td><Td className="text-sm">{u.title}</Td><Td className="text-sm">{u.series?.code}</Td>
                <Td className="whitespace-nowrap text-sm">{u.date_from?.slice(0, 4) ?? "—"}–{u.date_to?.slice(0, 4) ?? ""}</Td><Td className="text-sm">{u.box ?? "—"}</Td><Td className="text-sm">{u.retention_until ? dateFr(u.retention_until) : "—"}</Td></tr>))}
          </Table>
          {t.note && <p className="mt-3 text-sm"><span className="text-muted">Observations du service : </span>{t.note}</p>}
        </Card>
        {archivist && t.status === "propose" && (
          <Card title="Prise en charge">
            <form action={decideTransfer.bind(null, id, true)} className="flex flex-col gap-2" data-transfer-decide>
              <Field label="Emplacement de rangement"><Select name="location_id" required defaultValue=""><option value="">—</option>{(locs ?? []).map((l) => <option key={l.id} value={l.id}>{l.code} · {l.label}</option>)}</Select></Field>
              <Field label="Observations"><Input name="note" /></Field>
              <div className="flex gap-2"><Submit>Accepter le versement</Submit><Submit variant="ghost" formAction={decideTransfer.bind(null, id, false)}>Refuser</Submit></div>
            </form>
          </Card>)}
      </div>
    </>
  );
}
