import Link from "next/link";
import { notFound } from "next/navigation";
import { Card, Field, Input, Notice, PageHeader } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { CLINICAL } from "@/lib/types";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fullName } from "@/lib/format";
import { BARTHEL, IMPAIRMENT, barthelLevel } from "@/lib/specialties";
import { addBarthel, addGoal, addMeasure, recordDeviceStep, reviewGoal } from "../actions";
import { Badge, Select } from "@/components/ui";
import { DOMAIN, GOAL_STATUS, SCALE } from "@/lib/onco-safety";

export const metadata = { title: "Plan de rééducation" };
const DEVICE_STEPS: Record<string, { label: string; next: string[] }> = {
  prescrit: { label: "Prescrit", next: ["essaye"] },
  essaye: { label: "Essai effectué", next: ["prete", "delivre"] },
  prete: { label: "Prêté", next: ["forme", "retourne", "maintenance"] },
  delivre: { label: "Délivré", next: ["forme", "retourne", "maintenance"] },
  forme: { label: "Formation effectuée", next: ["retourne", "maintenance"] },
  retourne: { label: "Retourné", next: [] },
  maintenance: { label: "En maintenance", next: ["retourne"] },
};

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "medecin", "infirmier", "direction", "qualite"]);
  const { id } = await params; const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: r }, { data: ev }, { data: goals }, { data: meas }] = await Promise.all([
    supabase.from("rehab_plans").select("*, patient:patients(first_name, last_name, file_number)").eq("id", id).maybeSingle(),
    supabase.from("rehab_assessments").select("id, barthel, items, note, assessed_at, by:profiles(full_name)").eq("plan_id", id).order("assessed_at"),
    supabase.from("rehab_goals").select("*").eq("plan_id", id).order("due_on"),
    supabase.from("rehab_measures").select("*").eq("plan_id", id).order("measured_at", { ascending: false }),
  ]);
  if (!r) notFound();
  const devices = can(staff, CLINICAL) ? await supabase.from("rehab_devices")
    .select("id, label, status, asset_reference, note, updated_at").eq("plan_id", id)
    .order("updated_at", { ascending: false }) : null;
  const p = r.patient as { first_name: string; last_name: string; file_number: string };
  const pts = (ev ?? []).map((e, i) => ({ x: 20 + i * (360 / Math.max(1, (ev ?? []).length - 1 || 1)), y: 110 - e.barthel }));
  return (
    <>
      <PageHeader title={`Rééducation — ${fullName(p)}`} subtitle={`${p.file_number} · ${r.condition} · ${IMPAIRMENT[r.impairment]} · depuis le ${dateFr(r.started_on)}`} actions={<Link className="text-sm text-primary" href="/reeducation">← Rééducation</Link>} />
      {sp.ok === "barthel" && <div data-barthel-ok><Notice tone="ok">Indice de Barthel : {sp.score}/100 ({barthelLevel(Number(sp.score))}).</Notice></div>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      {sp.ok === "appareillage" && <Notice tone="ok">Étape d’appareillage enregistrée.</Notice>}
      {devices && <section id="appareillage" className="mb-6">
        <Card title="Appareillage et aides techniques">
          {devices.error ? <Notice tone="danger">Le suivi des aides techniques est indisponible.</Notice> : <>
            <ul className="divide-y divide-line">
              {(devices.data ?? []).map((device) => {
                const current = DEVICE_STEPS[device.status];
                return <li key={device.id} className="py-3 text-sm">
                  <p><strong>{device.label}</strong> · {current?.label}{device.asset_reference ? ` · ${device.asset_reference}` : ""}</p>
                  <p className="text-muted">{dateFr(device.updated_at.slice(0, 10))} · {device.note}</p>
                  {current?.next.length > 0 && <form action={recordDeviceStep.bind(null, id, device.id)} className="mt-2 flex flex-wrap items-end gap-2">
                    <Field label="Étape"><Select name="step">{current.next.map((key) =>
                      <option key={key} value={key}>{DEVICE_STEPS[key].label}</option>)}</Select></Field>
                    {device.status === "essaye" && <Field label="Référence du matériel"><Input name="reference" maxLength={100} required /></Field>}
                    <Field label="Compte rendu"><Input name="note" minLength={3} maxLength={500} required /></Field>
                    <Submit variant="secondary">Enregistrer</Submit>
                  </form>}
                </li>;
              })}
            </ul>
            {can(staff, ["admin", "medecin"]) && <form action={recordDeviceStep.bind(null, id, null)} className="mt-3 flex flex-wrap items-end gap-2">
              <Field label="Aide technique"><Input name="label" minLength={2} maxLength={120} required /></Field>
              <Field label="Indication ou référence de prescription"><Input name="note" minLength={3} maxLength={500} required /></Field>
              <Submit>Enregistrer la prescription</Submit>
            </form>}
          </>}
        </Card>
      </section>}
      {sp.ok && ["objectif", "bilan", "mesure"].includes(sp.ok) && <Notice tone="ok">Enregistré.</Notice>}
      <div className="mb-6 grid gap-6 lg:grid-cols-2">
        <Card title="Objectifs SMART">
          <div className="flex flex-col gap-2 text-sm">
            {(goals ?? []).map((g) => (
              <div key={g.id} className="rounded-lg border border-line p-2" data-goal={g.status}>
                <p><Badge tone={g.status === "atteint" ? "ok" : g.status === "en_cours" ? "neutral" : "warn"}>{GOAL_STATUS[g.status]}</Badge> <b>{g.goal}</b> <span className="text-xs text-muted">({DOMAIN[g.domain]})</span></p>
                <p className="text-xs">{g.measure} : {g.baseline ?? "?"} → cible {g.target} avant le {dateFr(g.due_on)}{g.result ? ` · obtenu : ${g.result}` : ""}</p>
                {g.status === "en_cours" && <form action={reviewGoal.bind(null, id, g.id)} className="mt-1 flex flex-wrap gap-1"><Select name="status" className="py-1 text-xs">{["atteint", "partiel", "non_atteint", "abandonne"].map((k) => <option key={k} value={k}>{GOAL_STATUS[k]}</option>)}</Select><Input name="result" placeholder="Valeur obtenue" className="h-8 w-32 text-xs" /><Submit variant="ghost" className="px-2 py-1 text-xs">Bilan</Submit></form>}
              </div>
            ))}
            <form action={addGoal.bind(null, id)} className="mt-2 grid gap-2 border-t border-line pt-2 sm:grid-cols-2" data-goal-form>
              <Select name="domain">{Object.entries(DOMAIN).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
              <Input name="goal" placeholder="Marcher seul jusqu'au marché" />
              <Input name="measure" placeholder="Périmètre de marche sans aide" />
              <Input name="baseline" placeholder="Initial : 20 m" />
              <Input name="target" placeholder="Cible : 300 m" />
              <Input name="due" type="date" />
              <div className="sm:col-span-2"><Submit variant="secondary">Ajouter l&apos;objectif</Submit></div>
            </form>
          </div>
        </Card>
        <Card title="Échelles fonctionnelles">
          <form action={addMeasure.bind(null, id)} className="mb-3 flex flex-wrap items-end gap-2" data-measure-form>
            <Select name="scale">{Object.entries(SCALE).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select>
            <Input name="value" inputMode="decimal" placeholder="Valeur" className="w-24" />
            <Submit variant="secondary">Mesurer</Submit>
          </form>
          <ul className="text-sm">{(meas ?? []).map((m) => <li key={m.id} data-measure={m.scale}>{dateFr(m.measured_at)} · {SCALE[m.scale].label} : <b>{String(m.value).replace(".", ",")} {SCALE[m.scale].unit}</b>{SCALE[m.scale].hint && ((m.scale === "tug" && m.value > 13.5) || (m.scale === "berg" && m.value < 45)) ? <Badge tone="danger">{SCALE[m.scale].hint}</Badge> : null}</li>)}</ul>
        </Card>
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="flex flex-col gap-6 lg:col-span-2">
          <Card title="Objectifs et aides techniques"><p className="whitespace-pre-line text-sm">{r.goals}</p><p className="mt-2 text-sm text-muted">Aides : {(r.devices ?? []).join(", ") || "aucune"}{r.equal_opportunity_card ? " · carte d’égalité des chances à constituer" : ""}</p></Card>
          <Card title="Évolution de l’autonomie (indice de Barthel, 0 à 100)">
            {(ev ?? []).length === 0 ? <p className="text-sm text-muted">Aucune évaluation.</p> : (
              <>
                <svg viewBox="0 0 400 120" className="h-32 w-full" role="img" aria-label="Évolution de l'indice de Barthel">
                  <line x1="20" y1="10" x2="380" y2="10" stroke="currentColor" strokeOpacity=".15" /><line x1="20" y1="110" x2="380" y2="110" stroke="currentColor" strokeOpacity=".3" />
                  <polyline fill="none" stroke="var(--color-primary)" strokeWidth="2" points={pts.map((q) => `${q.x},${q.y}`).join(" ")} />
                  {pts.map((q, i) => <circle key={i} cx={q.x} cy={q.y} r="3" fill="var(--color-primary)" />)}
                </svg>
                <ul className="text-sm" data-evals>{(ev ?? []).map((e) => <li key={e.id}>{dateFr(e.assessed_at)} : <b>{e.barthel}/100</b> · {barthelLevel(e.barthel)} · {(e.by as unknown as { full_name: string } | null)?.full_name}{e.note ? ` — ${e.note}` : ""}</li>)}</ul>
              </>)}
          </Card>
        </div>
        <Card title="Nouvelle évaluation (Barthel)">
          <form action={addBarthel.bind(null, id)} className="flex flex-col gap-2 text-sm" data-barthel>
            {BARTHEL.map(([k, label, vals]) => (
              <label key={k} className="flex items-center justify-between gap-2">{label}
                <select name={k} defaultValue={vals[vals.length - 1]} className="rounded border border-line px-1 py-0.5">{vals.map((v) => <option key={v} value={v}>{v}</option>)}</select></label>))}
            <Field label="Observation"><Input name="note" /></Field>
            <Submit>Enregistrer</Submit>
          </form>
        </Card>
      </div>
    </>
  );
}
