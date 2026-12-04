import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Button, Card, Field, Input, Notice, PageHeader, Select, Textarea } from "@/components/ui";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr } from "@/lib/format";
import { CONSEQUENCE, MV_STATUS, VIGILANCE_VIEW } from "@/lib/materiovigilance";
import { MaintenanceNav } from "../../nav";
import { updateIncident } from "../../vigilance-actions";

export const metadata = { title: "Incident de matériovigilance" };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole([...VIGILANCE_VIEW]);
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: i } = await supabase.from("device_incidents").select("*, equipment:equipment(id, name, inventory_number, brand, model), reporter:profiles!device_incidents_reported_by_fkey(full_name)").eq("id", id).maybeSingle();
  if (!i) notFound();
  const e = i.equipment as { id: string; name: string; inventory_number: string | null; brand: string | null; model: string | null } | null;
  return (
    <>
      <PageHeader title={`Incident ${i.number}`} subtitle={`${e?.name ?? i.device_name} · ${dateTimeFr(i.occurred_at)} · ${i.location ?? ""}`} actions={<Link className="text-sm text-primary" href="/maintenance/materiovigilance">← Matériovigilance</Link>} />
      <MaintenanceNav current="/maintenance/materiovigilance" />
      {sp.ok && <Notice tone="ok">Incident mis à jour.</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <Card className="mb-6">
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <div><dt className="text-muted">Dispositif</dt><dd>{e ? <Link className="text-primary underline" href={`/maintenance/equipements/${e.id}`}>{e.name}</Link> : i.device_name}{e?.brand ? ` · ${e.brand} ${e.model ?? ""}` : ""}{i.manufacturer ? ` · ${i.manufacturer}` : ""}{i.lot_number ? ` · lot ${i.lot_number}` : ""}</dd></div>
          <div><dt className="text-muted">Conséquence</dt><dd><Badge tone={CONSEQUENCE[i.consequence].tone}>{CONSEQUENCE[i.consequence].label}</Badge>{i.patient_involved ? " · patient concerné" : ""}{i.device_withdrawn ? " · équipement retiré du service" : ""}</dd></div>
          <div className="sm:col-span-2"><dt className="text-muted">Description</dt><dd>{i.description}</dd></div>
          <div><dt className="text-muted">Déclaré par</dt><dd>{(i.reporter as { full_name: string } | null)?.full_name ?? "—"}</dd></div>
          <div><dt className="text-muted">État</dt><dd data-etat><Badge tone={MV_STATUS[i.status].tone}>{MV_STATUS[i.status].label}</Badge>{i.authority_declared_on ? ` le ${dateFr(i.authority_declared_on)}${i.authority_reference ? ` (${i.authority_reference})` : ""}` : ""}</dd></div>
        </dl>
      </Card>
      {can(staff, ["admin", "technique", "qualite"]) && (
        <Card title="Analyse et déclaration">
          <form action={updateIncident.bind(null, id)} className="grid gap-3 sm:grid-cols-3" data-form-analyse>
            <Field label="État"><Select name="status" defaultValue={i.status}>{Object.entries(MV_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select></Field>
            <Field label="Déclaré à l'autorité le"><Input name="authority_declared_on" type="date" defaultValue={i.authority_declared_on ?? ""} /></Field>
            <Field label="Référence de la déclaration"><Input name="authority_reference" defaultValue={i.authority_reference ?? ""} /></Field>
            <Field label="Analyse et mesures prises" className="sm:col-span-3"><Textarea name="analysis" rows={3} defaultValue={i.analysis ?? ""} /></Field>
            <div><Button>Enregistrer</Button></div>
          </form>
          <p className="mt-2 text-xs text-muted">Les incidents graves et les risques d&apos;incident grave se déclarent sans délai à l&apos;autorité compétente selon la procédure en vigueur ; reportez ici la date et la référence de la déclaration.</p>
        </Card>)}
    </>
  );
}
