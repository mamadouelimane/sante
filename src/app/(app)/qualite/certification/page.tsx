import Link from "next/link";
import { Badge, Button, Card, Field, Input, Notice, PageHeader, Select, Table, Td, Textarea } from "@/components/ui";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr } from "@/lib/format";
import { CAMPAIGN_KIND, certScore } from "@/lib/certification";
import { QualityNav } from "../nav";
import { addCriteria, addFramework, openCampaign } from "./actions";

export const metadata = { title: "Certification et accréditation" };
type F = { id: string; name: string; version: string | null; issuer: string | null; notes: string | null; cert_criteria: { id: string; chapter: string }[] };
type C = { id: string; name: string; kind: string; visit_date: string | null; status: string; framework: { name: string }; cert_assessments: { level: string }[] };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "qualite", "direction"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: fws }, { data: camps }] = await Promise.all([
    supabase.from("cert_frameworks").select("id, name, version, issuer, notes, cert_criteria(id, chapter)").eq("active", true).order("created_at"),
    supabase.from("cert_campaigns").select("id, name, kind, visit_date, status, framework:cert_frameworks(name), cert_assessments(level)").order("created_at", { ascending: false }),
  ]);
  const fs = (fws ?? []) as unknown as F[];
  const cs = (camps ?? []) as unknown as C[];
  const edit = can(staff, ["admin", "qualite"]);
  return (
    <>
      <PageHeader title="Certification et accréditation" subtitle="Référentiel de l'établissement, campagnes d'auto-évaluation et visites, preuves et non-conformités reliées au plan d'actions" />
      <QualityNav current="/qualite/certification" full />
      {sp.ok && <Notice tone="ok">Enregistré{Number(sp.ok) > 0 ? ` : ${sp.ok} critère(s) ajouté(s)` : ""}.</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <Notice tone="info">Aucun référentiel officiel n&apos;est fourni : saisissez ou collez celui qui s&apos;applique à l&apos;établissement (manuel national, accréditation internationale). Les critères de la démonstration sont indicatifs.</Notice>
      <h2 className="mb-2 mt-4 text-base font-semibold">Campagnes</h2>
      <Table head={["Campagne", "Référentiel", "Type", "Visite prévue", "Avancement", "Conformité", ""]} empty="Aucune campagne.">
        {cs.map((c) => { const lv = c.cert_assessments.map((a) => a.level); const done = lv.filter((l) => l !== "non_evalue").length; const sc = certScore(lv); return (
          <tr key={c.id} data-campagne={c.name}><Td><Link className="font-semibold text-primary" href={`/qualite/certification/${c.id}`}>{c.name}</Link></Td><Td className="text-sm">{c.framework.name}</Td><Td className="text-sm">{CAMPAIGN_KIND[c.kind]}</Td>
            <Td className="text-sm">{c.visit_date ? dateFr(c.visit_date) : "—"}</Td><Td className="tabular-nums">{done}/{lv.length}</Td>
            <Td>{sc === null ? "—" : <Badge tone={sc >= 80 ? "ok" : sc >= 60 ? "warn" : "danger"}>{sc} %</Badge>}</Td><Td>{c.status === "cloturee" && <Badge tone="neutral">Clôturée</Badge>}</Td></tr>); })}
      </Table>
      {edit && fs.length > 0 && (
        <Card title="Ouvrir une campagne" className="mt-4">
          <form action={openCampaign} className="grid gap-2 sm:grid-cols-4" data-form-campagne>
            <Field label="Référentiel"><Select name="framework_id">{fs.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</Select></Field>
            <Field label="Nom"><Input name="name" placeholder="Auto-évaluation 2027" /></Field>
            <Field label="Type"><Select name="kind" defaultValue="auto_evaluation">{Object.entries(CAMPAIGN_KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            <Field label="Date de visite"><Input name="visit_date" type="date" /></Field>
            <div><Button>Ouvrir</Button></div>
          </form>
        </Card>)}
      <h2 className="mb-2 mt-6 text-base font-semibold">Référentiels</h2>
      {fs.map((f) => (
        <Card key={f.id} title={`${f.name}${f.version ? ` — ${f.version}` : ""}`} className="mb-4">
          <div className="text-sm" data-referentiel={f.name}>{f.cert_criteria.length} critère(s) en {new Set(f.cert_criteria.map((c) => c.chapter)).size} chapitre(s){f.issuer ? ` · ${f.issuer}` : ""}</div>
          {f.notes && <p className="mt-1 text-xs text-muted">{f.notes}</p>}
          {edit && <form action={addCriteria.bind(null, f.id)} className="mt-3 flex flex-col gap-2" data-form-criteres={f.name}>
            <Textarea name="criteria" rows={3} placeholder="Chapitre ; Code ; Intitulé ; critique (oui) ; aide — une ligne par critère" /><div><Button variant="secondary">Ajouter ces critères</Button></div></form>}
        </Card>))}
      {edit && (
        <Card title="Nouveau référentiel">
          <form action={addFramework} className="flex flex-col gap-2" data-form-referentiel>
            <div className="grid gap-2 sm:grid-cols-3"><Field label="Nom"><Input name="name" required /></Field><Field label="Version"><Input name="version" /></Field><Field label="Organisme"><Input name="issuer" /></Field></div>
            <Field label="Critères (collés depuis un tableur : chapitre ; code ; intitulé ; critique ; aide)"><Textarea name="criteria" rows={5} /></Field>
            <div><Button>Créer le référentiel</Button></div>
          </form>
        </Card>)}
    </>
  );
}
