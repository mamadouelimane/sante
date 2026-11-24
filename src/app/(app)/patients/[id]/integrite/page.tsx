import Link from "next/link";
import { Badge, Card, PageHeader, Table, Td } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr } from "@/lib/format";

export const metadata = { title: "Intégrité du dossier" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  await requireRole(["admin", "direction", "qualite", "medecin"]);
  const { id } = await params;
  const supabase = await createClient();
  const [{ data: p }, { data }] = await Promise.all([
    supabase.from("patients").select("first_name, last_name, file_number").eq("id", id).maybeSingle(),
    supabase.rpc("patient_ledger", { p_patient: id }),
  ]);
  const rows = (data ?? []) as { record_table: string; label: string; record_id: string; versions: number; last_at: string; sealed: boolean; anchored: boolean }[];
  return (
    <>
      <PageHeader title="Intégrité du dossier médical" subtitle={p ? `${p.last_name} ${p.first_name} · ${p.file_number}` : undefined} actions={<Link className="text-sm text-primary" href={`/patients/${id}`}>← Dossier</Link>} />
      <Card title={`${rows.length} document(s) protégé(s) par le registre d'intégrité`}>
        <Table head={["Document", "Versions", "Dernière inscription", "Protection", ""]} empty="Aucun document protégé pour ce patient.">
          {rows.map((r) => (
            <tr key={r.record_table + r.record_id} data-doc={r.record_table}>
              <Td className="font-medium">{r.label}</Td><Td className="tabular-nums">{r.versions}</Td><Td className="text-sm">{dateTimeFr(r.last_at)}</Td>
              <Td>{r.anchored ? <Badge tone="ok">Scellé et ancré</Badge> : r.sealed ? <Badge tone="ok">Scellé</Badge> : <Badge>À sceller cette nuit</Badge>}</Td>
              <Td><Link className="text-sm text-primary" href={`/securite/registre/document?table=${r.record_table}&id=${r.record_id}`}>Vérifier</Link></Td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
