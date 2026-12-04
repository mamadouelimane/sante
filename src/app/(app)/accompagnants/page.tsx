import Link from "next/link";
import { Badge, Button, Card, Field, Input, Notice, PageHeader, Select, Stat } from "@/components/ui";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { fullName, timeFr } from "@/lib/format";
import { addCompanion, addVisit, endCompanion, endVisit, saveVisitRule } from "./actions";

export const metadata = { title: "Accompagnants et visiteurs" };
export const dynamic = "force-dynamic";
const OK: Record<string, string> = { fin: "Accompagnant retiré.", visite: "Visite enregistrée.", depart: "Départ du visiteur enregistré.", regles: "Règles de visite enregistrées." };
type A = { id: string; ward_id: string; patient: { first_name: string; last_name: string; file_number: string } | null; ward: { name: string } | null; bed: { number: string } | null };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "accueil", "infirmier", "medecin", "direction", "caisse"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: adm }, { data: comps }, { data: vis }, { data: rules }, { data: wards }, { data: iso }] = await Promise.all([
    supabase.from("admissions").select("id, ward_id, patient_id, patient:patients(first_name, last_name, file_number), ward:wards(name), bed:beds(number)").eq("status", "en_cours").order("admitted_at"),
    supabase.from("companions").select("id, admission_id, full_name, phone, relationship, badge, meals, lodging, started_at").is("ended_at", null),
    supabase.from("visits").select("id, admission_id, visitor_name, arrived_at, warnings").is("left_at", null),
    supabase.from("ward_visit_rules").select("*"),
    supabase.from("wards").select("id, name").eq("active", true).order("name"),
    supabase.from("isolation_precautions").select("patient_id").is("ended_at", null),
  ]);
  const as = (adm ?? []) as unknown as (A & { patient_id: string })[];
  const q = (sp.q ?? "").toLowerCase().trim();
  const list = as.filter((a) => !q || `${a.patient?.first_name} ${a.patient?.last_name} ${a.patient?.file_number} ${a.ward?.name}`.toLowerCase().includes(q));
  const isolated = new Set((iso ?? []).map((x) => x.patient_id));
  const cs = (comps ?? []) as { id: string; admission_id: string; full_name: string; phone: string | null; relationship: string | null; badge: string; meals: boolean; lodging: boolean }[];
  const vs = (vis ?? []) as { id: string; admission_id: string; visitor_name: string; arrived_at: string; warnings: string[] }[];
  const rule = new Map((rules ?? []).map((r) => [r.ward_id, r]));
  const sel = <Select name="admission_id" required defaultValue={sp.admission ?? ""}><option value="">Patient hospitalisé…</option>{as.map((a) => <option key={a.id} value={a.id}>{a.patient ? fullName(a.patient) : ""} — {a.ward?.name}{a.bed ? `, lit ${a.bed.number}` : ""}</option>)}</Select>;
  return (
    <>
      <PageHeader title="Accompagnants et visiteurs" subtitle="Garde-malades avec badge, repas et hébergement ; visites selon les horaires de chaque unité, avec alerte pour les patients en isolement"
        actions={<Link className="text-sm font-semibold text-primary" href="/depots">Dépôts de valeurs</Link>} />
      {sp.ok && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.alerte && <Notice tone="warn"><span data-alerte-visite>Attention : {sp.alerte}.</span></Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <div className="mb-6 grid gap-4 sm:grid-cols-4" data-accompagnants-stats>
        <Stat label="Accompagnants présents" value={String(cs.length)} /><Stat label="Repas d'accompagnants à servir" value={String(cs.filter((c) => c.meals).length)} />
        <Stat label="Hébergés" value={String(cs.filter((c) => c.lodging).length)} /><Stat label="Visiteurs présents" value={String(vs.length)} />
      </div>
      <div className="mb-6 grid gap-6 xl:grid-cols-2">
        <Card title="Nouvel accompagnant">
          <form action={addCompanion} className="grid gap-2 sm:grid-cols-2" data-form-accompagnant>
            <Field label="Patient" className="sm:col-span-2">{sel}</Field>
            <Field label="Nom complet"><Input name="full_name" required /></Field><Field label="Lien avec le patient"><Input name="relationship" /></Field>
            <Field label="Téléphone"><Input name="phone" /></Field><Field label="Pièce d'identité (type et n°)"><Input name="id_document" /></Field>
            <div className="flex gap-4 text-sm"><label className="flex items-center gap-1"><input type="checkbox" name="meals" /> Repas</label><label className="flex items-center gap-1"><input type="checkbox" name="lodging" /> Hébergement</label></div>
            <div><Button>Enregistrer et imprimer le badge</Button></div>
          </form>
        </Card>
        <Card title="Arrivée d'un visiteur">
          <form action={addVisit} className="grid gap-2 sm:grid-cols-2" data-form-visite>
            <Field label="Patient visité" className="sm:col-span-2">{sel}</Field>
            <Field label="Nom du visiteur"><Input name="visitor_name" required /></Field><Field label="Téléphone"><Input name="phone" /></Field>
            <div><Button variant="secondary">Enregistrer l&apos;arrivée</Button></div>
          </form>
        </Card>
      </div>
      <form className="mb-3"><input name="q" defaultValue={sp.q ?? ""} placeholder="Chercher un patient, un dossier, une unité" className="w-96 rounded-lg border border-line px-3 py-2 text-sm" /></form>
      <div className="grid gap-3 lg:grid-cols-2 xl:grid-cols-3">
        {list.map((a) => {
          const r = rule.get(a.ward_id), mine = cs.filter((c) => c.admission_id === a.id), v = vs.filter((x) => x.admission_id === a.id);
          return (
            <div key={a.id} className="rounded-[var(--radius-card)] border border-line bg-surface p-3 text-sm" data-hospitalise={a.patient?.file_number}>
              <div className="flex justify-between gap-2"><b>{a.patient ? fullName(a.patient) : "—"}</b>{isolated.has(a.patient_id) && <Badge tone="danger">Isolement</Badge>}</div>
              <div className="text-xs text-muted">{a.ward?.name}{a.bed ? `, lit ${a.bed.number}` : ""}{r?.visit_from ? ` · visites ${String(r.visit_from).slice(0, 5)}–${String(r.visit_to).slice(0, 5)}` : ""}{r ? ` · ${r.companions_allowed} accompagnant(s) admis` : ""}</div>
              {mine.map((c) => <div key={c.id} className="mt-1 flex items-center justify-between" data-accompagnant={c.badge}><span>{c.full_name} <span className="text-xs text-muted">({c.relationship ?? "—"}) · {c.badge}{c.meals ? " · repas" : ""}{c.lodging ? " · hébergé" : ""}</span></span>
                <span className="flex gap-2"><Link className="text-xs text-primary underline" href={`/accompagnants/badge/${c.id}`}>Badge</Link><form action={endCompanion.bind(null, c.id)}><button className="text-xs text-muted underline">Retirer</button></form></span></div>)}
              {v.map((x) => <div key={x.id} className="mt-1 flex items-center justify-between" data-visiteur={x.visitor_name}><span>Visite : {x.visitor_name} <span className="text-xs text-muted">depuis {timeFr(x.arrived_at)}</span>{x.warnings.length > 0 && <Badge tone="warn">!</Badge>}</span><form action={endVisit.bind(null, x.id)}><button className="text-xs text-primary underline">Départ</button></form></div>)}
            </div>);
        })}
      </div>
      {can(staff, ["admin"]) && (
        <Card title="Règles de visite par unité" className="mt-6">
          <span id="regles" />
          <div className="grid gap-2">
            {(wards ?? []).map((w) => { const r = rule.get(w.id); return (
              <form key={w.id} action={saveVisitRule.bind(null, w.id)} className="flex flex-wrap items-end gap-2 text-sm" data-regle={w.name}>
                <span className="w-56 font-medium">{w.name}</span>
                <Field label="Visites de"><Input name="visit_from" type="time" defaultValue={r?.visit_from ? String(r.visit_from).slice(0, 5) : ""} /></Field>
                <Field label="à"><Input name="visit_to" type="time" defaultValue={r?.visit_to ? String(r.visit_to).slice(0, 5) : ""} /></Field>
                <Field label="Visiteurs simultanés"><Input name="max_visitors" type="number" min={0} max={20} defaultValue={r?.max_visitors ?? ""} className="w-20" /></Field>
                <Field label="Accompagnants"><Input name="companions_allowed" type="number" min={0} max={5} defaultValue={r?.companions_allowed ?? 1} className="w-20" /></Field>
                <Button variant="ghost">OK</Button>
              </form>); })}
          </div>
        </Card>)}
    </>
  );
}
