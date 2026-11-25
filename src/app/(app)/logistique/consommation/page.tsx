import { Card, Input, LinkButton, PageHeader, Table, Td } from "@/components/ui";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { fcfa, todayISO } from "@/lib/format";
import { STORE_KEEPERS, STORE_VIEW } from "@/lib/store";
import { StoreNav } from "../nav";

export const metadata = { title: "Consommation par service" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(STORE_VIEW);
  const sp = await searchParams;
  const ok = (d?: string) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null);
  const to = ok(sp.au) ?? todayISO();
  const from = ok(sp.du) ?? `${to.slice(0, 8)}01`;
  const { data } = await (await createClient()).rpc("consumption_by_department", { p_from: from, p_to: to });
  const rows = (data ?? []) as { department_id: string | null; department: string; cost_center: string | null; lines: number; value: number }[];
  const total = rows.reduce((s, r) => s + Number(r.value), 0);
  return (
    <>
      <PageHeader title="Consommation par service" subtitle="Sorties du magasin valorisées au coût moyen pondéré, imputées au service qui les a demandées"
        actions={<LinkButton variant="secondary" href={`/logistique/consommation/export?du=${from}&au=${to}`}>Exporter (CSV)</LinkButton>} />
      <StoreNav current="/logistique/consommation" keeper={can(staff, STORE_KEEPERS)} />
      <form className="mb-4 flex flex-wrap items-center gap-2 text-sm">Du <Input type="date" name="du" defaultValue={from} className="w-auto" /> au <Input type="date" name="au" defaultValue={to} className="w-auto" />
        <button className="h-10 rounded-[10px] border border-line-strong bg-surface px-3 font-semibold">Afficher</button></form>
      <Card>
        <Table head={["Service", "Centre de coût", "Lignes livrées", "Valeur", "Part"]} empty="Aucune sortie sur la période.">
          {rows.map((r) => (
            <tr key={r.department_id ?? "none"} data-conso={r.department}>
              <Td className="font-semibold">{r.department}</Td><Td className="text-sm">{r.cost_center ?? "—"}</Td><Td className="tabular-nums">{r.lines}</Td>
              <Td className="tabular-nums">{fcfa(r.value)}</Td>
              <Td><div className="flex items-center gap-2"><div className="h-2 w-28 rounded-full bg-line"><div className="h-2 rounded-full bg-primary" style={{ width: `${total ? Math.round((100 * Number(r.value)) / total) : 0}%` }} /></div><span className="text-xs tabular-nums text-muted">{total ? Math.round((100 * Number(r.value)) / total) : 0} %</span></div></Td>
            </tr>))}
        </Table>
        {rows.length > 0 && <p className="mt-3 text-right text-sm font-semibold">Total : {fcfa(total)}</p>}
      </Card>
    </>
  );
}
