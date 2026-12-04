import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, LinkButton, PageHeader, Table, Td } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fullName } from "@/lib/format";

export const metadata = { title: "Audiogrammes" };

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  await requireRole(["admin", "medecin", "infirmier"]);
  if ((await params).code !== "ORL") notFound();
  const supabase = await createClient();
  const { data } = await supabase.from("specialty_exams").select("id, created_at, results, level, patient:patients(id, first_name, last_name, file_number)").eq("form", "orl_audiometrie").order("created_at", { ascending: false }).limit(100);
  type R = { id: string; created_at: string; level: string; results: Record<string, string | number>; patient: { id: string; first_name: string; last_name: string; file_number: string } | null };
  return (
    <>
      <PageHeader title="Audiogrammes" subtitle="ORL : audiométries tonales tracées (oreille droite en rouge, gauche en bleu), perte moyenne et classification de chaque oreille"
        actions={<><LinkButton href="/specialites/orl">Nouvelle audiométrie</LinkButton><Link className="text-sm text-primary" href="/services-cliniques/ORL">← ORL</Link></>} />
      <Table head={["Date", "Patient", "Oreille droite", "Oreille gauche", "", ""]} empty="Aucune audiométrie enregistrée.">
        {((data ?? []) as unknown as R[]).map((r) => (
          <tr key={r.id} data-audiometrie={r.patient?.file_number}>
            <Td>{dateFr(r.created_at)}</Td><Td>{r.patient ? fullName(r.patient) : "—"}</Td>
            <Td>{r.results.perte_moyenne_od_db} dB · {r.results.classification_od}</Td><Td>{r.results.perte_moyenne_og_db} dB · {r.results.classification_og}</Td>
            <Td>{r.level !== "normal" && <Badge tone={r.level === "urgent" ? "danger" : "warn"}>{r.level === "urgent" ? "Urgent" : "À surveiller"}</Badge>}</Td>
            <Td><Link className="text-primary underline" href={`/services-cliniques/ORL/audiogrammes/${r.id}`}>Voir le tracé</Link></Td>
          </tr>))}
      </Table>
    </>
  );
}
