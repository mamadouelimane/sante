import Link from "next/link";
import { Notice, PageHeader, Table, Td } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Mes engagements" };

export default async function Page({ searchParams }: { searchParams: Promise<{ vue?: string }> }) {
  const staff = await requireRole(["admin", "medecin", "infirmier"]);
  const { vue } = await searchParams;
  const db = await createClient();
  const today = new Date().toISOString().slice(0, 10);
  const completed = vue === "clotures";
  const overdue = vue === "retard";
  let query = db.from("admission_commitments")
    .select("id, admission_id, title, due_on, completed_at, evidence, admissions!inner(number, discharged_at)")
    .eq("owner_id", staff.id);
  query = completed ? query.not("completed_at", "is", null) : query.is("completed_at", null);
  if (overdue) query = query.lt("due_on", today);
  query = completed ? query.order("completed_at", { ascending: false }) : query.order("due_on");
  const { data, error } = await query.order("id").limit(100);
  const rows = (data ?? []) as unknown as {
    id: string; admission_id: string; title: string; due_on: string; completed_at: string | null; evidence: string | null;
    admissions: { number: number; discharged_at: string | null };
  }[];

  return <>
    <PageHeader title="Mes engagements" actions={<Link href="/mon-espace" className="text-primary">Mon espace</Link>} />
    <nav className="mb-4 flex flex-wrap gap-4" aria-label="Filtrer mes engagements">
      <Link className="text-primary" href="/mon-espace/engagements" aria-current={!completed && !overdue ? "page" : undefined}>À traiter</Link>
      <Link className="text-primary" href="?vue=retard" aria-current={overdue ? "page" : undefined}>En retard</Link>
      <Link className="text-primary" href="?vue=clotures" aria-current={completed ? "page" : undefined}>Clôturés</Link>
    </nav>
    {error ? <Notice tone="danger">Impossible de charger vos engagements.</Notice> :
      <Table head={["Action attendue", "Séjour", "Échéance", "Suivi"]} empty="Aucun engagement dans cette vue.">
        {rows.map((row) => <tr key={row.id}>
          <Td><Link className="text-primary underline" href={`/admissions/${row.admission_id}/engagements`}>{row.title}</Link></Td>
          <Td>Nº {row.admissions.number}{row.admissions.discharged_at && " · Patient sorti"}</Td>
          <Td>{row.due_on}</Td>
          <Td>{row.completed_at ? row.evidence : row.due_on < today ? "En retard" : "À traiter"}</Td>
        </tr>)}
      </Table>}
    {rows.length === 100 && <p className="mt-3 text-sm text-muted">Les 100 premiers engagements de cette vue sont affichés.</p>}
  </>;
}
