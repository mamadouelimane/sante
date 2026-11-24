import Link from "next/link";
import { Badge, Card, Field, Input, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, todayISO } from "@/lib/format";
import { QUALITY, QUALITY_VIEW } from "@/lib/types";
import { AUDIT_STATUS, type Template } from "@/lib/audits";
import { QualityNav } from "../nav";
import { planAudit } from "./actions";

export const metadata = { title: "Audits qualité" };
export const dynamic = "force-dynamic";
type Row = { id: string; number: string; planned_for: string; status: string; score: number | null; template: { title: string; target: number } | null; department: { name: string } | null };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(QUALITY_VIEW);
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: tpls }, { data: depts }, { data: rows }] = await Promise.all([
    supabase.from("audit_templates").select("id, code, title, theme, kind, sample_label, items, target, source").eq("active", true).order("theme"),
    supabase.from("departments").select("id, name").eq("active", true).order("name"),
    supabase.from("audits").select("id, number, planned_for, status, score, template:audit_templates(title, target), department:departments(name)").order("planned_for", { ascending: false }).limit(200),
  ]);
  const list = (rows ?? []) as unknown as Row[];
  const t = todayISO();
  const late = list.filter((a) => a.status === "planifie" && a.planned_for < t).length;
  const closed = list.filter((a) => a.status === "clos" && a.score !== null);
  const reach = closed.filter((a) => a.score! >= (a.template?.target ?? 90)).length;
  return (
    <>
      <PageHeader title="Audits qualité" subtitle="Grilles d'évaluation des pratiques par service : hygiène des mains, check-list du bloc, dossier patient, identitovigilance, circuit du médicament." />
      <QualityNav current="/qualite/audits" full />
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="mb-6 flex flex-wrap gap-2 text-sm" data-synthese>
        <Badge>{list.length} audit(s)</Badge>
        <Badge tone={late ? "danger" : "neutral"}>{late} en retard</Badge>
        <Badge tone="ok">{closed.length ? `${reach} sur ${closed.length} clos atteignent l'objectif` : "Aucun audit clos"}</Badge>
      </div>
      {can(staff, QUALITY) && (
        <Card title="Planifier un audit">
          <form action={planAudit} className="grid gap-3 sm:grid-cols-5" data-planifier>
            <Field label="Grille" className="sm:col-span-2"><Select name="template" required defaultValue="">
              <option value="">— Choisir —</option>
              {((tpls ?? []) as Template[]).map((x) => <option key={x.id} value={x.id}>{x.title} · objectif {x.target} %</option>)}
            </Select></Field>
            <Field label="Service"><Select name="department" defaultValue="">{[<option key="" value="">Établissement entier</option>, ...(depts ?? []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)]}</Select></Field>
            <Field label="Date"><Input type="date" name="date" defaultValue={t} required /></Field>
            <Field label="Échantillon" hint="Dossiers, patients ou interventions"><Input type="number" name="samples" min={1} max={30} defaultValue={5} /></Field>
            <div className="sm:col-span-5"><Submit>Planifier</Submit></div>
          </form>
        </Card>
      )}
      <div className="mt-6">
        <Table head={["N°", "Grille", "Service", "Date", "État", "Score"]} empty="Aucun audit.">
          {list.map((a) => (
            <tr key={a.id} data-audit={a.number}>
              <Td><Link className="font-semibold text-primary" href={`/qualite/audits/${a.id}`}>{a.number}</Link></Td>
              <Td>{a.template?.title}</Td><Td>{a.department?.name ?? "Établissement"}</Td>
              <Td className={a.status === "planifie" && a.planned_for < t ? "font-semibold text-danger" : ""}>{dateFr(a.planned_for)}</Td>
              <Td><Badge tone={AUDIT_STATUS[a.status].tone}>{AUDIT_STATUS[a.status].label}</Badge></Td>
              <Td>{a.score !== null ? <span className={a.score >= (a.template?.target ?? 90) ? "font-semibold text-ok" : "font-semibold text-danger"}>{String(a.score).replace(".", ",")} %</span> : "—"}</Td>
            </tr>
          ))}
        </Table>
      </div>
    </>
  );
}
