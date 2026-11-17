import Link from "next/link";
import { Badge, PageHeader, Table, Td } from "@/components/ui";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr } from "@/lib/format";
import { QUALITY_VIEW } from "@/lib/types";
import { CATEGORY, INC_STATUS, SEVERITY } from "@/lib/quality";
import { QualityNav } from "../nav";

export const metadata = { title: "Événements indésirables" };
type E = { id: string; number: string; category: string; severity: number; occurred_at: string; status: string; anonymous: boolean; description: string; department: { code: string | null } | null };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await getStaff();
  const sp = await searchParams;
  const full = can(staff, QUALITY_VIEW);
  const supabase = await createClient();
  let q = supabase.from("incidents").select("id, number, category, severity, occurred_at, status, anonymous, description, department:departments(code)").order("occurred_at", { ascending: false }).limit(500);
  if (!full) q = q.eq("reported_by", staff.id);
  if (sp.etat) q = q.eq("status", sp.etat);
  if (sp.type) q = q.eq("category", sp.type);
  const { data } = await q;
  const rows = (data ?? []) as unknown as E[];
  return (
    <>
      <PageHeader title={full ? "Événements indésirables" : "Mes déclarations"} subtitle={`${rows.length} événement(s)`} />
      <QualityNav current="/qualite/evenements" full={full} />
      {full && (
        <form className="mb-4 flex flex-wrap gap-3">
          <select name="type" defaultValue={sp.type ?? ""} className="rounded-lg border border-line px-3 py-2 text-sm"><option value="">Tous les types</option>{Object.entries(CATEGORY).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          <select name="etat" defaultValue={sp.etat ?? ""} className="rounded-lg border border-line px-3 py-2 text-sm"><option value="">Tous les états</option>{Object.entries(INC_STATUS).map(([k, s]) => <option key={k} value={k}>{s.label}</option>)}</select>
          <button className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white">Filtrer</button>
        </form>)}
      <Table head={["N°", "Date", "Type", "Service", "Gravité", "Résumé", "État"]} empty="Aucun événement.">
        {rows.map((e) => (
          <tr key={e.id} data-incident={e.number}>
            <Td><Link className="font-semibold text-primary" href={`/qualite/evenements/${e.id}`}>{e.number}</Link>{e.anonymous && <div className="text-xs text-muted">anonyme</div>}</Td>
            <Td>{dateFr(e.occurred_at)}</Td><Td className="text-sm">{CATEGORY[e.category]}</Td><Td className="text-sm">{e.department?.code ?? "—"}</Td>
            <Td><Badge tone={SEVERITY[e.severity].tone}>{SEVERITY[e.severity].label}</Badge></Td>
            <Td className="max-w-xs truncate text-sm">{e.description}</Td>
            <Td><Badge tone={INC_STATUS[e.status].tone}>{INC_STATUS[e.status].label}</Badge></Td>
          </tr>))}
      </Table>
    </>
  );
}
