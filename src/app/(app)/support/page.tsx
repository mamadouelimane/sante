import Link from "next/link";
import { Badge, LinkButton, PageHeader, Table, Td } from "@/components/ui";
import { getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr } from "@/lib/format";
import { CATEGORY, PRIORITY, STATUS, late, type Ticket } from "@/lib/support";

export const metadata = { title: "Assistance" };

export default async function Page() {
  await getStaff();
  const supabase = await createClient();
  const { data } = await supabase.from("support_tickets").select("*").order("created_at", { ascending: false }).limit(100);
  const T = (data ?? []) as Ticket[];
  return (
    <>
      <PageHeader title="Assistance" subtitle="Vos demandes au support de Gravity Santé, avec des délais de prise en charge garantis" actions={<LinkButton href="/support/nouvelle">Nouvelle demande</LinkButton>} />
      <div className="mb-6 grid gap-3 sm:grid-cols-4">{Object.entries(PRIORITY).map(([k, p]) => <div key={k} className="rounded-lg border border-line bg-surface p-3 text-sm"><Badge tone={p.tone}>{p.label}</Badge><div className="mt-1 text-xs text-muted">{p.sla}</div></div>)}</div>
      <Table head={["Demande", "Catégorie", "Priorité", "État", "Ouverte le"]} empty="Aucune demande. En cas de problème, cliquez sur « Nouvelle demande » ou sur « Signaler un problème » dans l'aide.">
        {T.map((t) => { const l = late(t); return (
          <tr key={t.id} data-ticket={t.number}>
            <Td><Link className="font-medium hover:underline" href={`/support/${t.id}`}>{t.number} · {t.subject}</Link></Td>
            <Td className="text-sm">{CATEGORY[t.category]}</Td>
            <Td><Badge tone={PRIORITY[t.priority].tone}>{PRIORITY[t.priority].label}</Badge></Td>
            <Td className="text-sm">{STATUS[t.status]}{l && <div className="text-xs text-danger">{l}</div>}</Td>
            <Td className="whitespace-nowrap text-sm">{dateTimeFr(t.created_at)}</Td>
          </tr>); })}
      </Table>
    </>
  );
}
