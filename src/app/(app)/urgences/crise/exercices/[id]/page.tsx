import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Button, Card, Field, Input, Notice, PageHeader, Select, Textarea } from "@/components/ui";
import { PrintButton } from "@/components/print-button";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr } from "@/lib/format";
import { CRISIS_KIND, DRILL_FORMAT, LOG_KIND } from "@/lib/crisis";
import { addLog, debriefDrill } from "../../actions";

export const metadata = { title: "Exercice de crise" };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "direction", "medecin", "infirmier", "accueil", "qualite", "technique", "communication", "pharmacie"]);
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: d } = await supabase.from("crisis_drills").select("*").eq("id", id).maybeSingle();
  if (!d) notFound();
  const { data: log } = await supabase.from("crisis_log").select("id, at, kind, entry, author:profiles(full_name)").eq("drill_id", id).order("at");
  const pilot = can(staff, ["admin", "direction", "qualite"]);
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={`Exercice du ${dateFr(d.drill_date)}`} subtitle={`${CRISIS_KIND[d.crisis_kind]} · ${DRILL_FORMAT[d.format]} · ${d.scenario}`}
        actions={<><PrintButton /><Link className="text-sm text-primary print:hidden" href="/urgences/crise?vue=exercices">← Exercices</Link></>} />
      {sp.ok && <Notice tone="ok">Enregistré.</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <Card title="Main courante de l'exercice" className="mb-4">
        <ul className="mb-3 space-y-1 text-sm" data-main-courante>{((log ?? []) as unknown as { id: string; at: string; kind: string; entry: string; author: { full_name: string } | null }[]).map((l) => <li key={l.id}><span className="text-muted">{dateTimeFr(l.at)}</span> <Badge tone={LOG_KIND[l.kind][1]}>{LOG_KIND[l.kind][0]}</Badge> {l.entry}</li>)}</ul>
        <form action={addLog} className="flex flex-wrap items-end gap-2 print:hidden" data-form-main-courante><input type="hidden" name="drill_id" value={id} />
          <Field label="Type"><Select name="kind" defaultValue="info">{Object.entries(LOG_KIND).map(([k, [v]]) => <option key={k} value={k}>{v}</option>)}</Select></Field><div className="min-w-72 flex-1"><Field label="Entrée"><Input name="entry" required /></Field></div><Button variant="secondary">Consigner</Button></form>
      </Card>
      <Card title="Retour d'expérience">
        {pilot ? (
          <form action={debriefDrill.bind(null, id)} className="flex flex-col gap-2" data-form-retex>
            <div className="grid gap-2 sm:grid-cols-3"><Field label="État"><Select name="status" defaultValue={d.status === "prevu" ? "realise" : d.status}><option value="prevu">Prévu</option><option value="realise">Réalisé</option><option value="annule">Annulé</option></Select></Field>
              <Field label="Participants"><Input name="participants" type="number" min={0} defaultValue={d.participants ?? ""} /></Field><Field label="Délai de rappel du personnel (min)"><Input name="recall_minutes" type="number" min={0} defaultValue={d.recall_minutes ?? ""} /></Field></div>
            <Field label="Points forts"><Textarea name="strengths" rows={3} defaultValue={d.strengths ?? ""} /></Field>
            <Field label="Axes d'amélioration"><Textarea name="improvements" rows={3} defaultValue={d.improvements ?? ""} /></Field>
            <div><Button>Enregistrer le retour d&apos;expérience</Button></div>
          </form>
        ) : (
          <dl className="text-sm" data-retex><dt className="font-semibold">Points forts</dt><dd>{d.strengths ?? "—"}</dd><dt className="mt-2 font-semibold">Axes d&apos;amélioration</dt><dd>{d.improvements ?? "—"}</dd></dl>
        )}
      </Card>
    </div>
  );
}
