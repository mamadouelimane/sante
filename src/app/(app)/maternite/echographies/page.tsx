import Link from "next/link";
import { Badge, LinkButton, PageHeader, Table, Td } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fullName } from "@/lib/format";
import { SCAN_FLAG, SCAN_KIND, sa } from "@/lib/echo-blood-eye";

export const metadata = { title: "Échographies obstétricales" };
export const dynamic = "force-dynamic";

/** Toutes les échographies obstétricales récentes ; celles qui demandent un avis d'abord. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "medecin", "infirmier", "imagerie", "direction"]);
  const sp = await searchParams;
  const supabase = await createClient();
  let q = supabase.from("obstetric_scans").select("id, pregnancy_id, scanned_at, kind, ga_days_lmp, ga_days_scan, efw_g, flags, patient:patients(first_name, last_name, file_number)").order("scanned_at", { ascending: false }).limit(200);
  if (sp.vue === "attention") q = q.neq("flags", "{}");
  const { data } = await q;
  return (
    <>
      <PageHeader title="Échographies obstétricales" subtitle="Datation, morphologie et croissance de toutes les grossesses suivies"
        actions={<><LinkButton variant={sp.vue === "attention" ? "primary" : "secondary"} href={sp.vue === "attention" ? "/maternite/echographies" : "?vue=attention"}>{sp.vue === "attention" ? "Toutes" : "Points d'attention seulement"}</LinkButton><LinkButton variant="secondary" href="/maternite">Grossesses</LinkButton></>} />
      <Table head={["Date", "Patiente", "Type", "Terme", "Terme écho.", "Poids estimé", "Points d'attention"]} empty="Aucune échographie.">
        {(data ?? []).map((s) => { const p = s.patient as unknown as { first_name: string; last_name: string; file_number: string }; return (
          <tr key={s.id} data-echo-ligne={s.flags.length ? "attention" : "ok"}>
            <Td>{dateFr(s.scanned_at)}</Td>
            <Td><Link className="font-semibold text-primary" href={`/maternite/${s.pregnancy_id}/echographies`}>{fullName(p)}</Link> <span className="text-xs text-muted">{p.file_number}</span></Td>
            <Td>{SCAN_KIND[s.kind]}</Td><Td>{sa(s.ga_days_lmp)}</Td><Td>{sa(s.ga_days_scan)}</Td><Td>{s.efw_g != null ? `${s.efw_g} g` : "—"}</Td>
            <Td><span className="flex flex-wrap gap-1">{(s.flags as string[]).map((f) => <Badge key={f} tone={SCAN_FLAG[f]?.tone ?? "warn"}>{SCAN_FLAG[f]?.label ?? f}</Badge>)}</span></Td>
          </tr>
        ); })}
      </Table>
    </>
  );
}
