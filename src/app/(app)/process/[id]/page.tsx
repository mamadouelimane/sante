import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, Field, Input, Notice, PageHeader, Select, Table, Td, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr } from "@/lib/format";
import { DOC_KIND, PROCESS_KIND, RISK_STATUS, VERSION_STATUS, fmt, indicatorState } from "@/lib/process";
import { ProcessNav } from "../nav";
import { addIndicator, addMeasure, addReview, addRisk, saveProcess, setRiskStatus } from "../actions";

export const metadata = { title: "Processus" };
const OK: Record<string, string> = { cree: "Processus créé.", enregistre: "Processus enregistré.", indicateur: "Indicateur ajouté.", mesure: "Mesure enregistrée.", risque: "Risque enregistré.", revue: "Revue de processus enregistrée." };
const TONE = { ok: "ok", warn: "warn", danger: "danger", neutral: "neutral" } as const;
const month = (d: string) => new Date(d).toLocaleDateString("fr-FR", { month: "short", year: "2-digit" });

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await getStaff();
  const { id } = await params; const sp = await searchParams;
  const supabase = await createClient();
  const { data: p } = await supabase.from("processes").select("*, pilot:profiles(full_name)").eq("id", id).maybeSingle();
  if (!p) notFound();
  const [{ data: inds }, { data: risks }, { data: reviews }, { data: docs }, { data: actions }, { data: events }, { data: editor }, { data: people }] = await Promise.all([
    supabase.from("process_indicators").select("id, name, unit, target, better, frequency, measures:process_measures(period, value)").eq("process_id", id).order("created_at"),
    supabase.from("process_risks").select("*").eq("process_id", id).order("criticity", { ascending: false }),
    supabase.from("process_reviews").select("*, author:profiles(full_name)").eq("process_id", id).order("held_on", { ascending: false }),
    supabase.from("qdocs").select("id, code, title, kind, current:qdoc_versions!qdocs_current_version_fkey(version, status, review_due)").eq("process_id", id).order("code"),
    supabase.from("corrective_actions").select("id, title, status, due_date").eq("process_id", id).order("due_date"),
    supabase.from("incidents").select("id", { count: "exact" }).eq("process_id", id).limit(1),
    supabase.rpc("process_editor", { p_process: id }),
    supabase.from("profiles").select("id, full_name").eq("active", true).order("full_name").limit(500),
  ]);
  const canEdit = !!editor;
  const lastReview = (reviews ?? [])[0]?.held_on as string | undefined;
  const reviewDue = lastReview ? new Date(new Date(lastReview).setMonth(new Date(lastReview).getMonth() + p.review_months)) : null;
  const thisMonth = new Date().toISOString().slice(0, 7);
  return (
    <>
      <PageHeader title={`${p.code} · ${p.name}`} subtitle={`${PROCESS_KIND[p.kind].label} · pilote : ${(p.pilot as { full_name: string } | null)?.full_name ?? "à désigner"}`} />
      <ProcessNav current="/process" />
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      {reviewDue && reviewDue < new Date() && <Notice tone="warn">Revue de processus en retard : la dernière date du {dateFr(lastReview!)}.</Notice>}
      {!lastReview && <Notice tone="info">Aucune revue de processus enregistrée.</Notice>}
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-6">
          <Card title="Indicateurs">
            <div className="flex flex-col gap-4" data-indicators>
              {((inds ?? []) as unknown as { id: string; name: string; unit: string; target: number | null; better: string; measures: { period: string; value: number }[] }[]).map((i) => {
                const ms = [...i.measures].sort((a, b) => a.period.localeCompare(b.period)).slice(-6);
                const lastV = ms.at(-1)?.value;
                const st = indicatorState(lastV === undefined ? null : Number(lastV), i.target === null ? null : Number(i.target), i.better);
                const max = Math.max(...ms.map((m) => Number(m.value)), Number(i.target ?? 0), 1);
                return (
                  <div key={i.id} className="rounded-[12px] border border-line p-3" data-indicator={i.name}>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div><div className="font-semibold">{i.name}</div><div className="text-xs text-muted">Cible : {i.better === "bas" ? "≤" : "≥"} {fmt(i.target)} {i.unit}</div></div>
                      <Badge tone={TONE[st]}>{lastV === undefined ? "pas de mesure" : `${fmt(lastV)} ${i.unit}`}</Badge>
                    </div>
                    {ms.length > 0 && (
                      <div className="mt-3 flex h-16 items-end gap-2" aria-label="Dernières mesures">
                        {ms.map((m) => <div key={m.period} className="flex flex-1 flex-col items-center gap-1"><div className={`w-full rounded-t ${indicatorState(Number(m.value), i.target === null ? null : Number(i.target), i.better) === "ok" ? "bg-ok/70" : "bg-warn/70"}`} style={{ height: `${Math.max(6, (48 * Number(m.value)) / max)}px` }} title={`${fmt(m.value)} ${i.unit}`} /><span className="text-[10px] text-muted">{month(m.period)}</span></div>)}
                      </div>)}
                    {canEdit && (
                      <form action={addMeasure.bind(null, id, i.id)} className="mt-3 grid gap-2 sm:grid-cols-[170px_110px_minmax(0,1fr)_auto]" data-measure-form>
                        <Input type="month" name="period" defaultValue={thisMonth} aria-label="Mois" />
                        <Input name="value" inputMode="decimal" placeholder="Valeur" aria-label="Valeur" />
                        <Input name="note" placeholder="Commentaire" aria-label="Commentaire" />
                        <Submit variant="secondary">Saisir</Submit>
                      </form>)}
                  </div>);
              })}
              {(inds ?? []).length === 0 && <p className="text-sm text-muted">Aucun indicateur.</p>}
              {canEdit && (
                <form action={addIndicator.bind(null, id)} className="grid gap-2 sm:grid-cols-[2fr_0.7fr_0.7fr_1fr_auto]">
                  <Field label="Nouvel indicateur"><Input name="name" required /></Field>
                  <Field label="Unité"><Input name="unit" defaultValue="%" /></Field>
                  <Field label="Cible"><Input name="target" inputMode="decimal" /></Field>
                  <Field label="Meilleur si"><Select name="better"><option value="haut">plus haut</option><option value="bas">plus bas</option></Select></Field>
                  <div className="flex items-end"><Submit variant="secondary">Ajouter</Submit></div>
                </form>)}
            </div>
          </Card>
          <Card title="Risques du processus">
            <Table head={["Risque", "P × G", "Mesures de maîtrise", "État"]} empty="Aucun risque identifié.">
              {(risks ?? []).map((r) => (
                <tr key={r.id} data-risk={r.criticity}>
                  <Td className="text-sm">{r.description}</Td>
                  <Td className="whitespace-nowrap"><Badge tone={r.criticity >= 12 ? "danger" : r.criticity >= 8 ? "warn" : "ok"}>{r.likelihood} × {r.severity} = {r.criticity}</Badge></Td>
                  <Td className="text-sm text-muted">{r.mitigation ?? "—"}</Td>
                  <Td>{canEdit ? <form action={setRiskStatus.bind(null, id, r.id)} className="flex gap-1"><select name="status" defaultValue={r.status} className="h-9 rounded-[10px] border border-line-strong bg-surface px-2 text-sm" aria-label="État du risque">{Object.entries(RISK_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select><Submit variant="ghost" className="h-9 px-2 py-0">OK</Submit></form> : RISK_STATUS[r.status]}</Td>
                </tr>))}
            </Table>
            {canEdit && (
              <form action={addRisk.bind(null, id)} className="mt-4 grid gap-2 sm:grid-cols-[2fr_0.8fr_0.8fr_2fr_auto]" data-risk-form>
                <Field label="Risque"><Input name="description" required /></Field>
                <Field label="Probabilité"><Select name="likelihood">{[1, 2, 3, 4].map((n) => <option key={n}>{n}</option>)}</Select></Field>
                <Field label="Gravité"><Select name="severity">{[1, 2, 3, 4].map((n) => <option key={n}>{n}</option>)}</Select></Field>
                <Field label="Mesures de maîtrise"><Input name="mitigation" /></Field>
                <div className="flex items-end"><Submit variant="secondary">Ajouter</Submit></div>
              </form>)}
          </Card>
          <Card title="Revues de processus">
            <ol className="space-y-3">
              {(reviews ?? []).map((r) => (
                <li key={r.id} className="rounded-[12px] border border-line p-3 text-sm" data-review>
                  <div className="font-semibold">{dateFr(r.held_on)}{r.participants ? ` · ${r.participants}` : ""}</div>
                  <p className="mt-1 whitespace-pre-wrap">{r.summary}</p>
                  {r.decisions && <p className="mt-1 whitespace-pre-wrap"><span className="font-semibold">Décisions : </span>{r.decisions}</p>}
                </li>))}
            </ol>
            {canEdit && (
              <form action={addReview.bind(null, id)} className="mt-4 grid gap-2 sm:grid-cols-2" data-review-form>
                <Field label="Date"><Input type="date" name="held_on" defaultValue={new Date().toISOString().slice(0, 10)} /></Field>
                <Field label="Participants"><Input name="participants" /></Field>
                <Field label="Bilan (indicateurs, événements, audits)" className="sm:col-span-2"><Textarea name="summary" rows={3} required /></Field>
                <Field label="Décisions et actions" className="sm:col-span-2"><Textarea name="decisions" rows={2} /></Field>
                <div><Submit variant="secondary">Enregistrer la revue</Submit></div>
              </form>)}
          </Card>
        </div>
        <div className="flex flex-col gap-6">
          <Card title="Fiche du processus">
            {canEdit && ["admin", "qualite", "direction"].some((r) => r === staff.role || (staff.extra_roles ?? []).includes(r as never)) ? (
              <form action={saveProcess.bind(null, id)} className="flex flex-col gap-3" data-process-form>
                <Field label="Nom"><Input name="name" defaultValue={p.name} required /></Field>
                <input type="hidden" name="kind" value={p.kind} />
                <Field label="Pilote"><Select name="pilot_id" defaultValue={p.pilot_id ?? ""}><option value="">—</option>{(people ?? []).map((u) => <option key={u.id} value={u.id}>{u.full_name}</option>)}</Select></Field>
                <Field label="Finalité"><Textarea name="purpose" rows={2} defaultValue={p.purpose ?? ""} /></Field>
                <Field label="Périmètre"><Textarea name="scope" rows={2} defaultValue={p.scope ?? ""} /></Field>
                <Field label="Données d'entrée"><Textarea name="inputs" rows={2} defaultValue={p.inputs ?? ""} /></Field>
                <Field label="Données de sortie"><Textarea name="outputs" rows={2} defaultValue={p.outputs ?? ""} /></Field>
                <Field label="Revue tous les (mois)"><Input name="review_months" defaultValue={String(p.review_months)} inputMode="numeric" /></Field>
                <Submit variant="secondary">Enregistrer</Submit>
              </form>
            ) : (
              <dl className="space-y-2 text-sm">
                {[["Finalité", p.purpose], ["Périmètre", p.scope], ["Entrées", p.inputs], ["Sorties", p.outputs]].map(([k, v]) => <div key={k}><dt className="text-muted">{k}</dt><dd>{v || "—"}</dd></div>)}
                <div><dt className="text-muted">Revue</dt><dd>tous les {p.review_months} mois</dd></div>
              </dl>)}
          </Card>
          <Card title="Documents du processus" actions={<Link className="text-sm font-semibold text-primary" href={`/process/documents/nouveau?processus=${id}`}>+ Rédiger</Link>}>
            <ul className="space-y-2 text-sm" data-process-docs>
              {((docs ?? []) as unknown as { id: string; code: string; title: string; kind: string; current: { version: number; status: string; review_due: string | null } | null }[]).map((d) => (
                <li key={d.id}><Link className="font-semibold text-primary" href={`/process/documents/${d.id}`}>{d.title}</Link>
                  <div className="text-xs text-muted">{d.code} · {DOC_KIND[d.kind]}{d.current ? ` · v${d.current.version} ${VERSION_STATUS[d.current.status].label.toLowerCase()}` : " · en rédaction"}</div></li>))}
              {(docs ?? []).length === 0 && <li className="text-muted">Aucun document.</li>}
            </ul>
          </Card>
          <Card title="Qualité">
            <p className="text-sm">{(events ?? []).length ? "Des événements indésirables sont rattachés à ce processus." : "Aucun événement indésirable rattaché."} <Link className="text-primary" href="/qualite/evenements">Événements</Link></p>
            <ul className="mt-3 space-y-1 text-sm">{(actions ?? []).map((a) => <li key={a.id}>{a.title} <span className="text-xs text-muted">· {a.status}{a.due_date ? ` · échéance ${dateFr(a.due_date)}` : ""}</span></li>)}</ul>
            {(actions ?? []).length === 0 && <p className="mt-2 text-sm text-muted">Aucune action du plan qualité rattachée.</p>}
          </Card>
        </div>
      </div>
    </>
  );
}
