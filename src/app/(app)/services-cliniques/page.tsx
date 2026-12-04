import Link from "next/link";
import { Badge, Button, Card, Notice, PageHeader } from "@/components/ui";
import { fillDemoServices } from "./demo-actions";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { todayISO } from "@/lib/format";
import { POLES } from "@/lib/departments";
import { CARE_CODES_EXTRA, CARE_KINDS, SERVICE_ROLES } from "@/lib/service-spaces";

export const metadata = { title: "Services cliniques" };
export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(SERVICE_ROLES);
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: deps }, { data: visits }, { data: adms }] = await Promise.all([
    supabase.from("departments").select("id, code, name, pole, kind, active").not("code", "is", null).order("sort").order("name"),
    supabase.from("opd_visits").select("department_id, status").eq("visit_date", todayISO()).neq("status", "annulee").limit(5000),
    supabase.from("admissions").select("ward:wards!inner(department_id)").eq("status", "en_cours").limit(5000),
  ]);
  type D = { id: string; code: string; name: string; pole: string | null; kind: string; active: boolean };
  const care = ((deps ?? []) as D[]).filter((d) => d.active && (CARE_KINDS.includes(d.kind) || CARE_CODES_EXTRA.includes(d.code)));
  const q = (sp.q ?? "").trim().toLowerCase();
  const list = care.filter((d) => !q || d.name.toLowerCase().includes(q) || d.code.toLowerCase() === q);
  const vis = (visits ?? []) as { department_id: string | null; status: string }[];
  const hosp = new Map<string, number>();
  for (const a of (adms ?? []) as unknown as { ward: { department_id: string | null } }[]) if (a.ward.department_id) hosp.set(a.ward.department_id, (hosp.get(a.ward.department_id) ?? 0) + 1);
  const poles = [...POLES, ...new Set(list.map((d) => d.pole ?? "Autres").filter((p) => !(POLES as readonly string[]).includes(p)))];
  const mine = list.find((d) => d.id === staff.department_id);
  const demoAdmin = staff.role === "admin" && staff.clinic?.is_demo;
  const { data: doctors } = demoAdmin ? await supabase.from("profiles").select("department_id").eq("active", true).in("role", ["medecin", "infirmier"]) : { data: [] };
  const staffed = new Set((doctors ?? []).map((x) => x.department_id));
  const empty = care.filter((d) => !staffed.has(d.id)).length;
  return (
    <>
      <PageHeader title="Services cliniques" subtitle={`${care.length} services de soins : chacun a son espace de travail — patients du jour, consultation, hospitalisés, bloc, examens de spécialité, équipe`} />
      <form className="mb-4 flex gap-2"><input name="q" defaultValue={sp.q ?? ""} placeholder="Chercher un service (ex. ophtalmologie, ORL)" className="w-80 rounded-lg border border-line px-3 py-2 text-sm" /><button className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white">Chercher</button></form>
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      {sp.demo && <Notice tone="ok">{sp.demo} agent(s) de démonstration rattaché(s) à leur service.{Number(sp.reste) > 0 ? ` Il en reste ${sp.reste} à créer : relancez.` : " Tous les services de soins ont leur équipe."}</Notice>}
      {demoAdmin && (empty > 0 || Number(sp.reste) > 0) && (
        <Card title="Démonstration : équipes, unités et tarifs" className="mb-6">
          <p className="mb-3 text-sm">{empty} service(s) de soins n&apos;ont encore aucun agent. Ce bouton crée des agents fictifs rattachés à leur service (un médecin, chef de service s&apos;il n&apos;y en a pas, et un(e) infirmier(e) pour les services qui hospitalisent), ainsi que les unités et des tarifs indicatifs pour les nouveaux services. Ces agents ne se connectent pas.</p>
          <form action={fillDemoServices}><Button data-demo-equipes>Constituer les équipes de démonstration</Button></form>
        </Card>)}
      {mine && <p className="mb-4 text-sm">Votre service : <Link className="font-semibold text-primary underline" href={`/services-cliniques/${mine.code}`}>{mine.name}</Link></p>}
      {poles.map((pole) => {
        const ds = list.filter((d) => (d.pole ?? "Autres") === pole);
        if (!ds.length) return null;
        return (
          <section key={pole} className="mb-8" data-pole={pole}>
            <h2 className="mb-3 text-lg font-bold text-primary">{pole} <span className="text-sm font-normal text-muted">({ds.length})</span></h2>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {ds.map((d) => {
                const w = vis.filter((v) => v.department_id === d.id && v.status === "attente").length, c = vis.filter((v) => v.department_id === d.id).length, h = hosp.get(d.id) ?? 0;
                return (
                  <Link key={d.id} href={`/services-cliniques/${d.code}`} data-service={d.code} className="block rounded-[var(--radius-card)] border border-line bg-surface p-4 hover:border-primary">
                    <div className="font-semibold">{d.name}</div>
                    <div className="mt-2 flex flex-wrap gap-1 text-xs">
                      {w > 0 && <Badge tone="warn">{w} en attente</Badge>}
                      <Badge tone={c ? "info" : "neutral"}>{c} consultation(s) aujourd&apos;hui</Badge>
                      {h > 0 && <Badge tone="ok">{h} hospitalisé(s)</Badge>}
                    </div>
                  </Link>);
              })}
            </div>
          </section>);
      })}
    </>
  );
}
