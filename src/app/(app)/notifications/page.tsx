import Link from "next/link";
import { Badge, Notice, PageHeader, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr } from "@/lib/format";
import { acknowledge, readAll } from "./actions";

export const metadata = { title: "Alertes" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await getStaff();
  const sp = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase.from("notifications").select("*").order("created_at", { ascending: false }).limit(100);
  return (
    <>
      <PageHeader title="Mes alertes" subtitle="Les résultats critiques restent affichés jusqu'à ce que vous en accusiez réception." actions={<form action={readAll}><Submit variant="secondary">Tout marquer comme lu</Submit></form>} />
      {sp.ok && <Notice tone="ok">Réception confirmée.</Notice>}
      <Table head={["Date", "Alerte", "Détail", ""]} empty="Aucune alerte.">
        {(data ?? []).map((n) => (
          <tr key={n.id} className={n.level === "critical" && !n.acknowledged_at ? "bg-danger-soft/50" : n.read_at ? "opacity-60" : ""}>
            <Td className="tabular-nums">{dateTimeFr(n.created_at)}</Td>
            <Td><Badge tone={n.level === "critical" ? "danger" : n.level === "warn" ? "warn" : "info"}>{n.title}</Badge></Td>
            <Td>{n.body}{n.link && <> · <Link className="text-primary" href={n.link}>Ouvrir</Link></>}</Td>
            <Td>{n.acknowledged_at ? <span className="text-xs text-muted">Pris en compte {dateTimeFr(n.acknowledged_at)}</span> : <form action={acknowledge.bind(null, n.id)}><Submit className="px-3 py-1" pendingText="…">Pris en compte</Submit></form>}</Td>
          </tr>
        ))}
      </Table>
    </>
  );
}
