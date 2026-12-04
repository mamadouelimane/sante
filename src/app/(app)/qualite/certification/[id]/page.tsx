import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Button, Card, Notice, PageHeader, Stat } from "@/components/ui";
import { PrintButton } from "@/components/print-button";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr } from "@/lib/format";
import { CAMPAIGN_KIND, LEVEL, certScore } from "@/lib/certification";
import { actionFromAssessment, assess, closeCampaign } from "../actions";

export const metadata = { title: "Campagne de certification" };
type A = { id: string; level: string; evidence: string | null; comment: string | null; owner_id: string | null; owner: { full_name: string } | null;
  criterion: { chapter: string; code: string; title: string; guidance: string | null; critical: boolean; sort: number }; corrective_actions: { id: string; title: string; status: string }[] };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await getStaff();
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: c } = await supabase.from("cert_campaigns").select("id, name, kind, visit_date, status, framework:cert_frameworks(name, version)").eq("id", id).maybeSingle();
  if (!c) notFound();
  const [{ data }, { data: people }] = await Promise.all([
    supabase.from("cert_assessments").select("id, level, evidence, comment, owner_id, owner:profiles!cert_assessments_owner_id_fkey(full_name), criterion:cert_criteria(chapter, code, title, guidance, critical, sort), corrective_actions(id, title, status)").eq("campaign_id", id),
    supabase.from("profiles").select("id, full_name").eq("active", true).order("full_name"),
  ]);
  const as = ((data ?? []) as unknown as A[]).sort((a, b) => a.criterion.sort - b.criterion.sort);
  const q = can(staff, ["admin", "qualite"]);
  const open = c.status !== "cloturee";
  const chapters = [...new Set(as.map((a) => a.criterion.chapter))];
  const criticalNc = as.filter((a) => a.criterion.critical && a.level === "non_conforme");
  const fw = c.framework as unknown as { name: string; version: string | null };
  return (
    <>
      <PageHeader title={c.name} subtitle={`${CAMPAIGN_KIND[c.kind]} · ${fw.name}${fw.version ? ` (${fw.version})` : ""}${c.visit_date ? ` · visite le ${dateFr(c.visit_date)}` : ""}`}
        actions={<><PrintButton /><Link className="text-sm text-primary print:hidden" href="/qualite/certification">← Certification</Link></>} />
      {sp.ok && <Notice tone="ok">{sp.ok === "action" ? "Action corrective créée dans le plan d'actions." : "Enregistré."}</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <div className="mb-4 grid gap-4 sm:grid-cols-4" data-certif-stats>
        <Stat label="Conformité globale" value={certScore(as.map((a) => a.level)) === null ? "—" : `${certScore(as.map((a) => a.level))} %`} hint="conforme 1 · partiel 0,5 · non conforme 0" />
        <Stat label="Critères évalués" value={`${as.filter((a) => a.level !== "non_evalue").length}/${as.length}`} />
        <Stat label="Non-conformités" value={String(as.filter((a) => a.level === "non_conforme").length)} />
        <Stat label="Critères critiques non conformes" value={String(criticalNc.length)} />
      </div>
      <div className="mb-6 grid gap-2 sm:grid-cols-4" data-chapitres>
        {chapters.map((ch) => { const s = certScore(as.filter((a) => a.criterion.chapter === ch).map((a) => a.level)); return (
          <div key={ch} className="rounded-lg border border-line p-3 text-sm"><div className="font-semibold">{ch}</div><div className="mt-1 h-2 rounded bg-line"><div className="h-2 rounded bg-primary" style={{ width: `${s ?? 0}%` }} /></div><div className="mt-1 text-xs text-muted">{s === null ? "non évalué" : `${s} %`}</div></div>); })}
      </div>
      {chapters.map((ch) => (
        <Card key={ch} title={ch} className="mb-4">
          <div className="space-y-3">
            {as.filter((a) => a.criterion.chapter === ch).map((a) => { const mine = a.owner_id === staff.id; return (
              <div key={a.id} id={`c-${a.id}`} className="rounded-lg border border-line p-3 text-sm" data-critere={a.criterion.code}>
                <div className="flex flex-wrap items-center gap-2"><b>{a.criterion.code}</b> {a.criterion.title}{a.criterion.critical && <Badge tone="danger">Critique</Badge>}<Badge tone={LEVEL[a.level][1]}>{LEVEL[a.level][0]}</Badge>{a.owner && <span className="text-xs text-muted">pilote : {a.owner.full_name}</span>}</div>
                {a.criterion.guidance && <div className="text-xs text-muted">{a.criterion.guidance}</div>}
                {open && (q || mine) ? (
                  <form action={assess.bind(null, id, a.id)} className="mt-2 flex flex-wrap items-end gap-2 print:hidden">
                    <select name="level" defaultValue={a.level} className="rounded border border-line px-2 py-1" aria-label="Niveau">{Object.entries(LEVEL).map(([k, [v]]) => <option key={k} value={k}>{v}</option>)}</select>
                    <input name="evidence" defaultValue={a.evidence ?? ""} placeholder="Preuves (documents, audits, indicateurs)" className="w-72 rounded border border-line px-2 py-1" aria-label="Preuves" />
                    <input name="comment" defaultValue={a.comment ?? ""} placeholder="Commentaire" className="w-56 rounded border border-line px-2 py-1" aria-label="Commentaire" />
                    {q && <select name="owner_id" defaultValue={a.owner_id ?? ""} className="rounded border border-line px-2 py-1" aria-label="Pilote"><option value="">Pilote —</option>{(people ?? []).map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}</select>}
                    <Button variant="ghost" className="px-2 py-1">Enregistrer</Button>
                  </form>
                ) : (a.evidence || a.comment) && <div className="mt-1 text-xs">{a.evidence}{a.comment ? ` — ${a.comment}` : ""}</div>}
                {a.corrective_actions.map((x) => <div key={x.id} className="mt-1 text-xs" data-action-certif>Action : <Link className="text-primary" href="/qualite/plan-actions">{x.title}</Link> ({x.status.replace("_", " ")})</div>)}
                {q && ["non_conforme", "partiel"].includes(a.level) && a.corrective_actions.length === 0 && (
                  <form action={actionFromAssessment.bind(null, id, a.id, `${a.criterion.code} — ${a.criterion.title}`)} className="mt-1 print:hidden"><button className="text-xs text-primary underline" data-creer-action>Créer une action corrective</button></form>)}
              </div>); })}
          </div>
        </Card>))}
      {q && open && <form action={closeCampaign.bind(null, id)} className="print:hidden"><Button variant="secondary">Clôturer la campagne</Button></form>}
    </>
  );
}
