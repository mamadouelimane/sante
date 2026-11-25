import Link from "next/link";
import { Card, Input, LinkButton, PageHeader, Table, Td } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr } from "@/lib/format";

export const metadata = { title: "Traçabilité des implants" };
export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "medecin", "infirmier", "direction", "qualite"]);
  const sp = await searchParams;
  const q = (sp.q ?? "").trim();
  const supabase = await createClient();
  const { data } = q.length >= 3 ? await supabase.rpc("implant_recall", { p_query: q }) : { data: [] };
  const rows = (data ?? []) as { implant_id: string; patient: string; file_number: string; phone: string | null; description: string; gtin: string | null; lot: string | null; serial: string | null; implanted_at: string; surgery_id: string }[];
  return (
    <>
      <PageHeader title="Traçabilité des implants" subtitle="En cas de rappel d'un lot par le fabricant ou l'autorité de régulation, retrouvez immédiatement les patients concernés" actions={<LinkButton variant="secondary" href="/bloc">Programme</LinkButton>} />
      <form className="mb-4 flex gap-2"><Input name="q" defaultValue={q} placeholder="Numéro de lot, GTIN, série, fabricant ou description" className="w-96" aria-label="Recherche" /><button className="h-10 rounded-[10px] border border-line-strong bg-surface px-3 text-sm font-semibold">Rechercher</button></form>
      <Card title={q ? `${rows.length} patient(s) concerné(s)` : "Recherche"}>
        <Table head={["Patient", "Téléphone", "Implant", "Lot / série", "Posé le", ""]} empty={q ? "Aucun implant ne correspond." : "Saisissez au moins 3 caractères."}>
          {rows.map((r) => <tr key={r.implant_id} data-recall><Td className="text-sm">{r.patient}<div className="text-xs text-muted">{r.file_number}</div></Td><Td className="text-sm">{r.phone ?? "—"}</Td><Td className="text-sm">{r.description}</Td>
            <Td className="font-mono text-xs">{r.lot ?? "—"} / {r.serial ?? "—"}</Td><Td className="text-sm">{dateFr(r.implanted_at)}</Td><Td><Link className="text-sm text-primary" href={`/bloc/${r.surgery_id}`}>Intervention</Link></Td></tr>)}
        </Table>
      </Card>
    </>
  );
}
