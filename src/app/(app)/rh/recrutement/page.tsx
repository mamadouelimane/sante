import { Badge, Button, Card, Field, Input, Notice, PageHeader, Select, Stat } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr, fcfa } from "@/lib/format";
import { CONTRACT, STAGE } from "@/lib/hr-more";
import { HrNav } from "../nav";
import { addCandidate, addOpening, closeOpening, moveCandidate } from "../hr-more-actions";

export const metadata = { title: "Recrutement" };
type O = { forecast_year: number | null; forecast_cost_per_position: number | null; id: string; title: string; contract_type: string; positions: number; description: string | null; opened_on: string; closes_on: string | null; status: string; department: { name: string } | null;
  job_candidates: { id: string; full_name: string; phone: string | null; source: string | null; stage: string; interview_at: string | null; score: number | null; notes: string | null }[] };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "rh", "direction"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data }, { data: deps }] = await Promise.all([
    supabase.from("job_openings").select("id, title, contract_type, positions, description, opened_on, closes_on, status, forecast_year, forecast_cost_per_position, department:departments(name), job_candidates(id, full_name, phone, source, stage, interview_at, score, notes)").order("status").order("opened_on", { ascending: false }),
    supabase.from("departments").select("id, name").eq("active", true).order("sort").order("name"),
  ]);
  const os = (data ?? []) as unknown as O[];
  const open = os.filter((o) => o.status === "ouvert");
  const cands = open.flatMap((o) => o.job_candidates);
  return (
    <>
      <PageHeader title="Recrutement" subtitle="Postes ouverts, candidatures et entretiens jusqu'à la décision" />
      <HrNav current="/rh/recrutement" />
      {sp.ok && <Notice tone="ok">Enregistré.</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <div className="mb-6 grid gap-4 sm:grid-cols-4" data-recrutement-stats>
        <Stat label="Postes ouverts" value={String(open.length)} hint={`${open.reduce((s, o) => s + o.positions, 0)} poste(s) à pourvoir`} />
        <Stat label="Candidatures en cours" value={String(cands.filter((c) => !["retenue", "refusee"].includes(c.stage)).length)} />
        <Stat label="Entretiens prévus" value={String(cands.filter((c) => c.stage === "entretien" && c.interview_at && c.interview_at > new Date().toISOString()).length)} />
        <Stat label="Candidats retenus" value={String(cands.filter((c) => c.stage === "retenue").length)} />
      </div>
      {os.map((o) => (
        <Card key={o.id} title={`${o.title} — ${o.department?.name ?? "tous services"}`} className="mb-4">
          <span id={`p-${o.id}`} />
          <div className="mb-2 flex flex-wrap items-center gap-2 text-sm" data-poste={o.title}>
            <Badge tone={o.status === "ouvert" ? "info" : o.status === "pourvu" ? "ok" : "neutral"}>{o.status === "ouvert" ? "Ouvert" : o.status === "pourvu" ? "Pourvu" : "Annulé"}</Badge>
            <span>{CONTRACT[o.contract_type]} · {o.positions} poste(s) · ouvert le {dateFr(o.opened_on)}{o.closes_on ? ` · clôture le ${dateFr(o.closes_on)}` : ""}</span>
            {o.status === "ouvert" && <><form action={closeOpening.bind(null, o.id, "pourvu")}><button className="text-xs text-primary underline">Marquer pourvu</button></form><form action={closeOpening.bind(null, o.id, "annule")}><button className="text-xs text-muted underline">Annuler</button></form></>}
          </div>
          {o.forecast_year && o.forecast_cost_per_position && (
            <p className="mb-2 text-sm">Prévision {o.forecast_year} pour {o.positions} poste(s) : {fcfa(o.positions * o.forecast_cost_per_position)}</p>
          )}
          {o.description && <p className="mb-2 text-sm text-muted">{o.description}</p>}
          <div className="space-y-2">
            {o.job_candidates.map((c) => (
              <form key={c.id} action={moveCandidate.bind(null, c.id)} className="flex flex-wrap items-end gap-2 rounded-lg border border-line p-2 text-sm" data-candidat={c.full_name}>
                <span className="w-48"><b>{c.full_name}</b><div className="text-xs text-muted">{c.phone}{c.source ? ` · ${c.source}` : ""}</div></span>
                <Badge tone={STAGE[c.stage][1]}>{STAGE[c.stage][0]}</Badge>
                <select name="stage" defaultValue={c.stage} className="rounded border border-line px-2 py-1" aria-label="Étape">{Object.entries(STAGE).map(([k, [v]]) => <option key={k} value={k}>{v}</option>)}</select>
                <input type="datetime-local" name="interview_at" defaultValue={c.interview_at ? c.interview_at.slice(0, 16) : ""} className="rounded border border-line px-2 py-1" aria-label="Entretien" />
                <input name="score" defaultValue={c.score ?? ""} placeholder="Note /20" className="w-20 rounded border border-line px-2 py-1" aria-label="Note" />
                <input name="notes" defaultValue={c.notes ?? ""} placeholder="Observations" className="w-56 rounded border border-line px-2 py-1" aria-label="Observations" />
                <Button variant="ghost" className="px-2 py-1">OK</Button>
                {c.interview_at && <span className="text-xs text-muted">entretien {dateTimeFr(c.interview_at)}</span>}
              </form>))}
          </div>
          {o.status === "ouvert" && (
            <form action={addCandidate.bind(null, o.id)} className="mt-3 flex flex-wrap items-end gap-2" data-form-candidat={o.title}>
              <Field label="Candidat"><Input name="full_name" required /></Field><Field label="Téléphone"><Input name="phone" /></Field><Field label="E-mail"><Input name="email" type="email" /></Field><Field label="Source"><Input name="source" /></Field>
              <Button variant="secondary">Ajouter la candidature</Button>
            </form>)}
        </Card>))}
      <Card title="Ouvrir un poste">
        <form action={addOpening} className="grid gap-2 sm:grid-cols-3" data-form-poste>
          <Field label="Intitulé"><Input name="title" required /></Field>
          <Field label="Service"><Select name="department_id" defaultValue=""><option value="">—</option>{(deps ?? []).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select></Field>
          <Field label="Contrat"><Select name="contract_type" defaultValue="cdi">{Object.entries(CONTRACT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
          <Field label="Nombre de postes"><Input name="positions" type="number" min={1} defaultValue={1} /></Field>
          <Field label="Clôture des candidatures"><Input name="closes_on" type="date" /></Field>
          <Field label="Profil recherché"><Input name="description" /></Field>
          <Field label="Exercice de prévision"><Input name="forecast_year" type="number" min={2020} max={2100} /></Field>
          <Field label="Coût employeur prévisionnel par poste sur cet exercice (FCFA)"><Input name="forecast_cost" type="number" min={1} max={1000000000000} /></Field>
          <div><Button>Ouvrir le poste</Button></div>
        </form>
      </Card>
    </>
  );
}
