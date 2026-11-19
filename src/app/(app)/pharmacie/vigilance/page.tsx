import Link from "next/link";
import { Badge, PageHeader, Stat, Table, Td } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr } from "@/lib/format";
import { SERIOUSNESS } from "@/lib/vigilance";

export const metadata = { title: "Pharmacovigilance" };

export default async function Page() {
  await requireRole(["admin", "pharmacie", "medecin", "infirmier", "qualite", "direction"]);
  const supabase = await createClient();
  const { data } = await supabase.from("adverse_drug_reactions").select("id, number, drug_name, reaction, onset_date, seriousness, status, reported_at, patient:patients(first_name, last_name, file_number)").order("reported_at", { ascending: false }).limit(300);
  type R = { id: string; number: number; drug_name: string; reaction: string; onset_date: string; seriousness: string; status: string; reported_at: string; patient: { first_name: string; last_name: string; file_number: string } | null };
  const list = (data ?? []) as unknown as R[];
  const byDrug = new Map<string, number>();
  for (const r of list) byDrug.set(r.drug_name, (byDrug.get(r.drug_name) ?? 0) + 1);
  return (
    <>
      <PageHeader title="Pharmacovigilance" subtitle="Effets indésirables déclarés, transmission au centre national de pharmacovigilance"
        actions={<Link className="text-sm text-primary underline" href="/pharmacie">Retour à la pharmacie</Link>} />
      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <Stat label="Déclarations" value={list.length} />
        <Stat label="Graves" value={list.filter((r) => r.seriousness !== "non_grave").length} />
        <Stat label="À transmettre" value={list.filter((r) => r.status === "declaree").length} />
      </div>
      <p className="mb-3 text-sm text-muted">Pour déclarer : ouvrez le dossier du patient › <b>Effet indésirable</b>. Médicaments les plus cités : {[...byDrug.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([d, n]) => `${d} (${n})`).join(", ") || "—"}.</p>
      <Table head={["N°", "Déclaré le", "Patient", "Médicament", "Effet", "Gravité", "Statut"]} empty="Aucune déclaration.">
        {list.map((r) => (
          <tr key={r.id} data-ei={r.number}>
            <Td><Link className="text-primary underline" href={`/pharmacie/vigilance/${r.id}`}>{r.number}</Link></Td><Td>{dateFr(r.reported_at)}</Td>
            <Td className="text-sm">{r.patient ? `${r.patient.first_name} ${r.patient.last_name}` : ""}</Td><Td>{r.drug_name}</Td>
            <Td className="max-w-xs truncate text-sm">{r.reaction}</Td>
            <Td><Badge tone={r.seriousness === "non_grave" ? "neutral" : "danger"}>{SERIOUSNESS[r.seriousness]}</Badge></Td>
            <Td><Badge tone={r.status === "transmise" ? "ok" : "warn"}>{r.status === "transmise" ? "Transmise" : "À transmettre"}</Badge></Td>
          </tr>
        ))}
      </Table>
    </>
  );
}
