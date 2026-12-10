import Link from "next/link";
import { Badge, LinkButton, PageHeader, Stat } from "@/components/ui";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { fcfa } from "@/lib/format";
import { DEPT_KIND, POLES, monthRange, type Act, type Fin } from "@/lib/departments";

export const metadata = { title: "Services de l'hôpital" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "direction", "medecin", "infirmier", "accueil", "caisse", "technique"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const m = monthRange();
  const fin = can(staff, ["admin", "direction", "caisse"]);
  const [{ data: deps }, { data: act }, { data: money }] = await Promise.all([
    supabase.from("departments").select("id, code, name, pole, kind, active, head:profiles!departments_head_id_fkey(full_name)").order("sort").order("name"),
    supabase.rpc("department_activity", { p_from: m.du, p_to: m.au }),
    fin ? supabase.rpc("department_finance", { p_from: m.du, p_to: m.au }) : Promise.resolve({ data: [] }),
  ]);
  const A = new Map(((act ?? []) as Act[]).map((a) => [a.department_id, a]));
  const F = new Map(((money ?? []) as Fin[]).map((x) => [x.department_id, x]));
  type D = { id: string; code: string | null; name: string; pole: string | null; kind: string; active: boolean; head: { full_name: string } | null };
  const all = (deps ?? []) as unknown as D[];
  const list = sp.tous ? all : all.filter((d) => d.active);
  const beds = [...A.values()].reduce((s, a) => s + Number(a.beds), 0), occ = [...A.values()].reduce((s, a) => s + Number(a.occupied), 0);
  const billed = [...F.values()].reduce((s, x) => s + Number(x.billed), 0);
  const poles = [...POLES, ...new Set(list.map((d) => d.pole ?? "Autres").filter((p) => !(POLES as readonly string[]).includes(p)))];

  return (
    <>
      <PageHeader title="Services de l'hôpital" subtitle="Organisation par pôles : chaque service est un centre d'activité rattaché aux finances centrales"
        actions={<>
          {can(staff, ["admin", "direction"]) && <LinkButton variant="secondary" href="/services/vitrine">Fiches de présentation</LinkButton>}
          {fin && <LinkButton variant="secondary" href="/rapports/services">Recettes par service</LinkButton>}
          <LinkButton variant="secondary" href={sp.tous ? "/services" : "/services?tous=1"}>{sp.tous ? "Services actifs" : "Tous les services"}</LinkButton>
        </>} />
      <div className="mb-6 grid gap-4 sm:grid-cols-4" data-services-kpis>
        <Stat label="Services actifs" value={all.filter((d) => d.active).length} hint={`${POLES.length} pôles`} />
        <Stat label="Lits" value={beds} hint={`${occ} occupés`} />
        <Stat label="Taux d'occupation" value={beds ? `${Math.round((100 * occ) / beds)} %` : "—"} />
        {fin ? <Stat label="Facturé ce mois" value={fcfa(billed)} /> : <Stat label="Consultations ce mois" value={[...A.values()].reduce((s, a) => s + Number(a.consultations), 0)} />}
      </div>
      {poles.map((pole) => {
        const ds = list.filter((d) => (d.pole ?? "Autres") === pole);
        if (!ds.length) return null;
        return (
          <section key={pole} className="mb-8" data-pole={pole}>
            <h2 className="mb-3 text-lg font-bold text-primary">{pole}</h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {ds.map((d) => {
                const a = A.get(d.id), f = F.get(d.id);
                return (
                  <Link key={d.id} href={`/services/${d.id}/accueil`} className="rounded-xl border border-line bg-white p-4 transition hover:border-primary" data-dept={d.code}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="font-semibold">{d.name}</div>
                      <span className="font-mono text-xs text-muted">{d.code}</span>
                    </div>
                    <div className="mt-1 text-xs text-muted">{DEPT_KIND[d.kind]}{d.head ? ` · chef : ${d.head.full_name}` : ""}</div>
                    <div className="mt-3 flex flex-wrap gap-1 text-xs">
                      {!d.active && <Badge>Inactif</Badge>}
                      {a && Number(a.beds) > 0 && <Badge tone={Number(a.occupied) / Number(a.beds) > 0.85 ? "danger" : "info"}>{a.occupied}/{a.beds} lits</Badge>}
                      {a && Number(a.consultations) > 0 && <Badge tone="primary">{a.consultations} consultation(s)</Badge>}
                      {f && Number(f.billed) > 0 && <Badge tone="ok">{fcfa(Number(f.billed))}</Badge>}
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>
        );
      })}
    </>
  );
}
