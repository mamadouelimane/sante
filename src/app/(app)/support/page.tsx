import Link from "next/link";
import { Badge, LinkButton, Notice, PageHeader, Table, Td } from "@/components/ui";
import { getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr } from "@/lib/format";
import { CATEGORY, PRIORITY, STATUS, late, type Ticket } from "@/lib/support";

export const metadata = { title: "Assistance" };

export default async function Page({ searchParams }: { searchParams: Promise<{ vue?: string }> }) {
  await getStaff();
  const supabase = await createClient();
  const { vue } = await searchParams;
  let query = supabase.from("support_tickets").select("*");
  if (vue === "en-cours") query = query.in("status", ["ouvert", "pris_en_charge", "attente_client"]);
  if (vue === "en-retard") {
    const now = new Date().toISOString();
    query = query.in("status", ["ouvert", "pris_en_charge", "attente_client"])
      .or(`and(first_response_at.is.null,due_response_at.lt.${now}),due_resolution_at.lt.${now}`);
  }
  const { data, error } = await query.order(vue === "en-retard" ? "due_resolution_at" : "created_at", { ascending: vue === "en-retard" }).limit(100);
  const T = (data ?? []) as Ticket[];
  return (
    <>
      <PageHeader title="Assistance" subtitle="Vos demandes au support de Gravity Santé, avec les échéances de prise en charge et de résolution" actions={<LinkButton href="/support/nouvelle">Nouvelle demande</LinkButton>} />
      <div className="mb-6 grid gap-3 sm:grid-cols-4">{Object.entries(PRIORITY).map(([k, p]) => <div key={k} className="rounded-lg border border-line bg-surface p-3 text-sm"><Badge tone={p.tone}>{p.label}</Badge><div className="mt-1 text-xs text-muted">{p.sla}</div></div>)}</div>
      <nav className="mb-4 flex flex-wrap gap-3" aria-label="Filtres des demandes">
        <Link href="/support" className="text-primary underline">Toutes</Link>
        <Link href="/support?vue=en-cours" className="text-primary underline">En cours</Link>
        <Link href="/support?vue=en-retard" className="text-primary underline">En retard</Link>
      </nav>
      {error && <Notice tone="danger">Impossible de charger les demandes.</Notice>}
      <Table head={["Demande", "Catégorie", "Priorité", "État", "Ouverte le"]} empty="Aucune demande dans cette vue.">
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
