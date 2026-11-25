import { Card, Notice, PageHeader, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr } from "@/lib/format";
import { ARCHIVISTS, SOURCE } from "@/lib/archives";
import { ArchivesNav } from "../nav";
import { deposit } from "../actions";

export const metadata = { title: "Archivage électronique" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(ARCHIVISTS);
  const sp = await searchParams;
  const { data } = await (await createClient()).rpc("archive_pending_documents");
  const rows = (data ?? []) as { source_type: string; source_id: string; label: string; signed_on: string | null }[];
  return (
    <>
      <PageHeader title="Archivage électronique" subtitle="Procès-verbaux signés, courriers traités, notes publiées et procédures qualité : une copie figée et son empreinte sont versées aux archives" />
      <ArchivesNav current="/archives/electronique" archivist />
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <Card title={`Documents à archiver (${rows.length})`}>
        <Table head={["Type", "Document", "Date", ""]} empty="Tous les documents définitifs sont archivés.">
          {rows.map((r) => (
            <tr key={`${r.source_type}-${r.source_id}`} data-pending={r.source_type}>
              <Td className="text-sm">{SOURCE[r.source_type]}</Td><Td className="text-sm">{r.label}</Td><Td className="text-sm">{r.signed_on ? dateFr(r.signed_on) : "—"}</Td>
              <Td><form action={deposit.bind(null, r.source_type, r.source_id)}><Submit variant="secondary" className="h-8 px-3 py-0 text-xs">Archiver</Submit></form></Td>
            </tr>))}
        </Table>
      </Card>
    </>
  );
}
