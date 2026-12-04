import Link from "next/link";
import { Badge, PageHeader, Stat, Table, Td } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr } from "@/lib/format";
import { SEC_KIND, SEVERITY } from "@/lib/surete";
import { SureteNav } from "../nav";

export const metadata = { title: "Incidents de sûreté" };

export default async function Page() {
  await requireRole(["admin", "direction", "technique", "accueil", "qualite", "rh"]);
  const supabase = await createClient();
  const since = new Date(Date.now() - 365 * 864e5).toISOString();
  const { data } = await supabase.from("security_incidents").select("id, number, occurred_at, location, kind, severity, staff_victim, injured, police_called, status").gte("occurred_at", since).order("occurred_at", { ascending: false });
  const is = data ?? [];
  const byKind = Object.entries(SEC_KIND).map(([k, v]) => [v, is.filter((i) => i.kind === k).length] as const).filter(([, n]) => n);
  return (
    <>
      <PageHeader title="Incidents de sûreté" subtitle="Registre des 12 derniers mois, suites données et clôture" actions={<Link className="text-sm text-primary" href="/surete/declarer">Déclarer</Link>} />
      <SureteNav current="/surete/incidents" />
      <div className="mb-4 grid gap-4 sm:grid-cols-4" data-incidents-stats>
        <Stat label="Incidents (12 mois)" value={String(is.length)} /><Stat label="Ouverts" value={String(is.filter((i) => i.status === "ouvert").length)} />
        <Stat label="Agents victimes" value={String(is.filter((i) => i.staff_victim).length)} /><Stat label="Police appelée" value={String(is.filter((i) => i.police_called).length)} />
      </div>
      <p className="mb-4 text-sm" data-par-nature>{byKind.map(([k, n]) => `${k} : ${n}`).join(" · ")}</p>
      <Table head={["N°", "Date", "Nature", "Lieu", "Gravité", "", "État"]} empty="Aucun incident.">
        {is.map((i) => <tr key={i.id} data-incident={i.number}><Td><Link className="font-semibold text-primary" href={`/surete/incidents/${i.id}`}>{i.number}</Link></Td><Td className="text-sm">{dateTimeFr(i.occurred_at)}</Td><Td className="text-sm">{SEC_KIND[i.kind]}</Td><Td className="text-sm">{i.location}</Td>
          <Td><Badge tone={SEVERITY[i.severity][1]}>{SEVERITY[i.severity][0]}</Badge></Td><Td className="text-xs">{[i.staff_victim && "agent victime", i.injured && "blessés", i.police_called && "police"].filter(Boolean).join(", ")}</Td>
          <Td><Badge tone={i.status === "ouvert" ? "warn" : "ok"}>{i.status === "ouvert" ? "Ouvert" : "Clos"}</Badge></Td></tr>)}
      </Table>
    </>
  );
}
