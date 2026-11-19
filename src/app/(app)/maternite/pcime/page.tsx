import Link from "next/link";
import { Badge, Button, Card, Field, Input, PageHeader, Stat, Table, Td } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr, fullName } from "@/lib/format";

export const metadata = { title: "PCIME" };
type R = { evaluations: number; rouge: number; jaune: number; vert: number; references: number; classements: { label: string; color: string; n: number }[] };
const TONE: Record<string, "danger" | "warn" | "ok"> = { rouge: "danger", jaune: "warn", vert: "ok" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "medecin", "infirmier", "direction"]);
  const sp = await searchParams;
  const now = new Date();
  const from = /^\d{4}-\d{2}-\d{2}$/.test(sp.du ?? "") ? sp.du : new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10);
  const to = /^\d{4}-\d{2}-\d{2}$/.test(sp.au ?? "") ? sp.au : now.toISOString().slice(0, 10);
  const supabase = await createClient();
  const [{ data }, { data: recent }] = await Promise.all([
    supabase.rpc("imci_report", { p_from: from, p_to: to }),
    supabase.from("imci_assessments").select("id, assessed_at, age_months, severity, follow_up, patient:patients(id, first_name, last_name, file_number)").order("assessed_at", { ascending: false }).limit(50),
  ]);
  const r = data as R;
  return (
    <>
      <PageHeader title="PCIME" subtitle="Enfants de 2 mois à 5 ans : classifications et références" actions={<Link className="text-sm text-primary" href="/maternite">Mère et enfant</Link>} />
      <form className="mb-3 flex flex-wrap items-end gap-2">
        <Field label="Du"><Input type="date" name="du" defaultValue={from} /></Field>
        <Field label="Au"><Input type="date" name="au" defaultValue={to} /></Field>
        <Button variant="secondary">Afficher</Button>
      </form>
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4" data-pcime-rapport>
        <Stat label="Évaluations" value={<span data-evaluations={r.evaluations}>{r.evaluations}</span>} />
        <Stat label="Rouge (référence)" value={r.rouge} hint={`${r.references} références`} />
        <Stat label="Jaune (traitement)" value={r.jaune} />
        <Stat label="Vert (domicile)" value={r.vert} />
      </div>
      <Card title="Classifications les plus fréquentes" className="mb-4">
        <Table head={["Classification", "Enfants"]} empty="—">{r.classements.map((c) => <tr key={c.label}><Td><Badge tone={TONE[c.color]}>{c.label}</Badge></Td><Td>{c.n}</Td></tr>)}</Table>
      </Card>
      <Card title="Dernières évaluations">
        <Table head={["Enfant", "Âge", "Date", "Gravité"]} empty="—">
          {((recent ?? []) as unknown as { id: string; assessed_at: string; age_months: number; severity: string; follow_up: string | null; patient: { id: string; first_name: string; last_name: string; file_number: string } | null }[]).map((a) => (
            <tr key={a.id}><Td><Link className="text-primary" href={`/patients/${a.patient?.id}/pcime?resultat=${a.id}`}>{fullName(a.patient)}</Link></Td><Td>{a.age_months} mois</Td><Td className="text-sm">{dateTimeFr(a.assessed_at)}</Td><Td><Badge tone={TONE[a.severity]}>{a.severity}</Badge></Td></tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
