import Link from "next/link";
import { Badge, Card, LinkButton, PageHeader } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { SPECIALTIES } from "@/lib/specialty-forms";

export const metadata = { title: "Spécialités" };
export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const q = sp.patient ? `?patient=${sp.patient}${sp.visite ? `&visite=${sp.visite}` : ""}` : "";
  await requireRole(["admin", "medecin", "infirmier", "direction", "qualite"]);
  const supabase = await createClient();
  const since = new Date(Date.now() - 30 * 864e5).toISOString();
  const { data } = await supabase.from("specialty_exams").select("specialty, level").gte("created_at", since).limit(5000);
  const { data: due } = await supabase.rpc("specialty_due", { p_horizon: 0 });
  const dueCount = (due ?? []).length;
  const count = (c: string, l?: string) => (data ?? []).filter((x) => x.specialty === c && (!l || x.level === l)).length;
  return (
    <>
      <PageHeader title="Spécialités médicales et chirurgicales" subtitle="Examens structurés, scores calculés selon les référentiels internationaux, alertes et indicateurs par spécialité (30 derniers jours)"
        actions={<LinkButton variant="secondary" href="/specialites/suivis">Suivis à faire{dueCount ? ` (${dueCount})` : ""}</LinkButton>} />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" data-specialties>
        {Object.entries(SPECIALTIES).map(([code, sp]) => (
          <Link key={code} href={`/specialites/${code}${q}`} className="block" data-specialty={code}>
            <Card title={sp.label}>
              <p className="text-sm text-muted">{sp.summary}</p>
              <p className="mt-2 flex flex-wrap gap-1 text-xs"><Badge>{count(code)} examen(s)</Badge>{count(code, "urgent") > 0 && <Badge tone="danger">{count(code, "urgent")} urgent(s)</Badge>}{count(code, "attention") > 0 && <Badge tone="warn">{count(code, "attention")} à surveiller</Badge>}</p>
            </Card>
          </Link>
        ))}
      </div>
    </>
  );
}
