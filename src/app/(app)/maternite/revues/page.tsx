import Link from "next/link";
import { Badge, Card, LinkButton, PageHeader, Table, Td } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr } from "@/lib/format";
import { AVOIDABLE, REVIEW_KIND } from "@/lib/maternity-safety";

export const metadata = { title: "Revues des décès maternels et périnatals" };
export const dynamic = "force-dynamic";

export default async function Page() {
  await requireRole(["admin", "medecin", "infirmier", "direction", "qualite"]);
  const { data } = await (await createClient()).from("mortality_reviews").select("id, kind, event_at, status, reviewed_on, avoidable, delay1, delay2, delay3, pregnancy:pregnancies(patient:patients(first_name, last_name))").order("status").order("event_at", { ascending: false }).limit(200);
  return (
    <>
      <PageHeader title="Revues des décès maternels et périnatals" subtitle="Chaque décès maternel, décès néonatal et mort-né ouvre une revue : causes, trois retards, actions correctrices" actions={<LinkButton variant="secondary" href="/maternite">Mère et enfant</LinkButton>} />
      <Card>
        <Table head={["Type", "Mère", "Date", "Revue", "Évitable", "Retards"]} empty="Aucun décès à revoir.">
          {((data ?? []) as unknown as { id: string; kind: string; event_at: string; status: string; reviewed_on: string | null; avoidable: string | null; delay1: boolean | null; delay2: boolean | null; delay3: boolean | null; pregnancy: { patient: { first_name: string; last_name: string } } | null }[]).map((r) => (
            <tr key={r.id} data-review={r.status}>
              <Td><Link className="font-semibold text-primary" href={`/maternite/revues/${r.id}`}>{REVIEW_KIND[r.kind]}</Link></Td>
              <Td className="text-sm">{r.pregnancy ? `${r.pregnancy.patient.first_name} ${r.pregnancy.patient.last_name}` : "—"}</Td>
              <Td className="text-sm">{dateTimeFr(r.event_at)}</Td>
              <Td>{r.status === "revue" ? <Badge tone="ok">Revue le {dateFr(r.reviewed_on)}</Badge> : <Badge tone="warn">À revoir</Badge>}</Td>
              <Td className="text-sm">{r.avoidable ? AVOIDABLE[r.avoidable] : "—"}</Td>
              <Td className="text-xs">{[r.delay1 && "1 (décider)", r.delay2 && "2 (atteindre)", r.delay3 && "3 (soins)"].filter(Boolean).join(", ") || "—"}</Td>
            </tr>))}
        </Table>
      </Card>
    </>
  );
}
