import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Button, Card, Field, Notice, PageHeader, Select, Textarea } from "@/components/ui";
import { PrintButton } from "@/components/print-button";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr } from "@/lib/format";
import { SEC_KIND, SEVERITY } from "@/lib/surete";
import { updateIncident } from "../../actions";

export const metadata = { title: "Incident de sûreté" };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await getStaff();
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: i } = await supabase.from("security_incidents").select("*, declarant:profiles(full_name)").eq("id", id).maybeSingle();
  if (!i) notFound();
  const mgr = can(staff, ["admin", "direction", "technique"]) && i.status === "ouvert";
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={`Incident ${i.number}`} subtitle={`${SEC_KIND[i.kind]} · ${i.location} · ${dateTimeFr(i.occurred_at)}`} actions={<><PrintButton /><Link className="text-sm text-primary print:hidden" href="/surete/incidents">← Incidents</Link></>} />
      {sp.ok && <Notice tone="ok">Enregistré.</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <Card className="mb-4">
        <div className="mb-2 flex flex-wrap gap-2"><Badge tone={SEVERITY[i.severity][1]}>{SEVERITY[i.severity][0]}</Badge><Badge tone={i.status === "ouvert" ? "warn" : "ok"} >{i.status === "ouvert" ? "Ouvert" : `Clos le ${dateTimeFr(i.closed_at)}`}</Badge>
          {i.staff_victim && <Badge tone="danger">Agent victime</Badge>}{i.injured && <Badge tone="danger">Blessés</Badge>}{i.police_called && <Badge tone="info">Police appelée</Badge>}</div>
        <p className="whitespace-pre-wrap text-sm">{i.description}</p>
        {i.persons && <p className="mt-2 text-sm">Personnes impliquées : {i.persons}</p>}
        <p className="mt-2 text-xs text-muted">Déclaré par {(i.declarant as { full_name: string } | null)?.full_name ?? "—"}</p>
        {!mgr && i.follow_up && <p className="mt-3 text-sm" data-suites><b>Suites données :</b> {i.follow_up}</p>}
      </Card>
      {mgr && (
        <Card title="Suites et clôture">
          <form action={updateIncident.bind(null, id)} className="flex flex-col gap-2" data-form-suites>
            <Field label="Gravité"><Select name="severity" defaultValue={i.severity}>{Object.entries(SEVERITY).map(([k, [v]]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            <Field label="Suites données (plainte, sanction, mesure de prévention, soutien de l'agent)"><Textarea name="follow_up" rows={3} defaultValue={i.follow_up ?? ""} /></Field>
            <label className="text-sm"><input type="checkbox" name="police_called" defaultChecked={i.police_called} /> Police appelée</label>
            <label className="text-sm"><input type="checkbox" name="close" /> Clore l&apos;incident</label>
            <div><Button>Enregistrer</Button></div>
          </form>
        </Card>)}
    </div>
  );
}
