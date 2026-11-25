import Link from "next/link";
import { Badge, Card, Input, Notice, PageHeader, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr } from "@/lib/format";
import { ARCHIVISTS } from "@/lib/archives";
import { ArchivesNav } from "../nav";
import { proposeTransfer } from "../actions";

export const metadata = { title: "Versements aux archives" };
const ST: Record<string, { label: string; tone: "warn" | "ok" | "danger" }> = { propose: { label: "À traiter", tone: "warn" }, accepte: { label: "Accepté", tone: "ok" }, refuse: { label: "Refusé", tone: "danger" } };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await getStaff();
  const archivist = can(staff, ARCHIVISTS);
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: me } = await supabase.from("profiles").select("department_id").eq("id", staff.id).maybeSingle();
  const [{ data: transfers }, { data: units }] = await Promise.all([
    supabase.from("archive_transfers").select("id, number, status, created_at, note, department:departments(name), units:archive_units(id)").order("created_at", { ascending: false }).limit(100),
    supabase.from("archive_units").select("id, number, title, closed_on, date_to, series:archive_series(code)").eq("status", "en_service").is("transfer_id", null)
      .eq(archivist ? "clinic_id" : "department_id", archivist ? staff.clinic_id : (me?.department_id ?? "00000000-0000-0000-0000-000000000000")).order("created_at").limit(200),
  ]);
  return (
    <>
      <PageHeader title="Versements aux archives" subtitle="Les services transfèrent au service des archives les dossiers qu'ils n'utilisent plus au quotidien" />
      <ArchivesNav current="/archives/versements" archivist={archivist} />
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Card title="Bordereaux de versement">
          <Table head={["N°", "Service", "Unités", "Date", "État"]} empty="Aucun versement.">
            {((transfers ?? []) as unknown as { id: string; number: string; status: string; created_at: string; department: { name: string } | null; units: { id: string }[] }[]).map((t) => (
              <tr key={t.id} data-transfer={t.number}><Td><Link className="font-semibold text-primary" href={`/archives/versements/${t.id}`}>{t.number}</Link></Td><Td className="text-sm">{t.department?.name}</Td>
                <Td>{t.units.length}</Td><Td className="text-sm">{dateFr(t.created_at)}</Td><Td><Badge tone={ST[t.status].tone}>{ST[t.status].label}</Badge></Td></tr>))}
          </Table>
        </Card>
        <Card title="Préparer un versement">
          {(units ?? []).length === 0 ? <p className="text-sm text-muted">Aucune unité de votre service à verser. <Link className="text-primary" href="/archives/unites/nouvelle">Enregistrer une unité</Link></p> : (
            <form action={proposeTransfer} className="flex flex-col gap-3" data-transfer-form>
              <ul className="max-h-80 space-y-1 overflow-y-auto text-sm">{((units ?? []) as unknown as { id: string; number: string; title: string; series: { code: string } | null }[]).map((u) => (
                <li key={u.id}><label className="flex items-start gap-2"><input type="checkbox" name="units" value={u.id} className="mt-1" /><span>{u.number} · {u.title} <span className="text-xs text-muted">({u.series?.code})</span></span></label></li>))}</ul>
              <Input name="note" placeholder="Observations (état matériel, lacunes…)" aria-label="Observations" />
              <Submit>Proposer le versement</Submit>
            </form>)}
        </Card>
      </div>
    </>
  );
}
