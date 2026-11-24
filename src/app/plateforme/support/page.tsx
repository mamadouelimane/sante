import Link from "next/link";
import { Badge, PageHeader, Select, Stat, Table, Td } from "@/components/ui";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr } from "@/lib/format";
import { CATEGORY, PRIORITY, STATUS, late, type Ticket } from "@/lib/support";

export const metadata = { title: "Support" };
const PR = { critique: 0, haute: 1, normale: 2, basse: 3 } as Record<string, number>;

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const supabase = await createClient();
  let q = supabase.from("support_tickets").select("*, clinic:clinics(name)").order("created_at", { ascending: false }).limit(300);
  if (sp.vue !== "toutes") q = q.not("status", "in", "(resolu,clos)");
  const [{ data }, { data: st }] = await Promise.all([q, supabase.rpc("support_stats")]);
  const T = ((data ?? []) as (Ticket & { clinic: { name: string } })[]).sort((a, b) => (PR[a.priority] - PR[b.priority]) || a.due_resolution_at.localeCompare(b.due_resolution_at));
  const s = (st ?? {}) as Record<string, number | null>;
  return (
    <>
      <PageHeader title="Support" subtitle="Demandes de tous les établissements, triées par priorité puis par échéance" />
      <div className="mb-6 grid gap-4 sm:grid-cols-4" data-support-stats>
        <Stat label="Demandes ouvertes" value={s.ouverts ?? 0} hint={`${s.critiques ?? 0} critique(s)`} />
        <Stat label="En retard" value={s.en_retard ?? 0} />
        <Stat label="Délais respectés (90 j)" value={s.respect_resolution === null || s.respect_resolution === undefined ? "—" : `${s.respect_resolution} %`} hint={`prise en charge : ${s.respect_prise_en_charge ?? "—"} %`} />
        <Stat label="Satisfaction (90 j)" value={s.satisfaction ? `${s.satisfaction} / 5` : "—"} />
      </div>
      <form className="mb-3 flex gap-2"><Select name="vue" defaultValue={sp.vue ?? ""}><option value="">Demandes ouvertes</option><option value="toutes">Toutes</option></Select><button className="rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-white">Afficher</button></form>
      <Table head={["Demande", "Établissement", "Priorité", "État", "Échéance"]} empty="Aucune demande.">
        {T.map((t) => { const l = late(t); return (
          <tr key={t.id} data-sup={t.number}>
            <Td><Link className="font-medium hover:underline" href={`/plateforme/support/${t.id}`}>{t.number} · {t.subject}</Link><div className="text-xs text-muted">{CATEGORY[t.category]}</div></Td>
            <Td className="text-sm">{t.clinic?.name}</Td>
            <Td><Badge tone={PRIORITY[t.priority].tone}>{PRIORITY[t.priority].label}</Badge></Td>
            <Td className="text-sm">{STATUS[t.status]}</Td>
            <Td className={`whitespace-nowrap text-sm ${l ? "font-semibold text-danger" : ""}`}>{dateTimeFr(t.due_resolution_at)}{l && <div className="text-xs">{l}</div>}</Td>
          </tr>); })}
      </Table>
    </>
  );
}
