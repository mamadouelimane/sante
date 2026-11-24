import Link from "next/link";
import { notFound } from "next/navigation";
import { Card, Field, Input, Notice, PageHeader } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fullName } from "@/lib/format";
import { BARTHEL, IMPAIRMENT, barthelLevel } from "@/lib/specialties";
import { addBarthel } from "../actions";

export const metadata = { title: "Plan de rééducation" };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "medecin", "infirmier", "direction", "qualite"]);
  const { id } = await params; const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: r }, { data: ev }] = await Promise.all([
    supabase.from("rehab_plans").select("*, patient:patients(first_name, last_name, file_number)").eq("id", id).maybeSingle(),
    supabase.from("rehab_assessments").select("id, barthel, items, note, assessed_at, by:profiles(full_name)").eq("plan_id", id).order("assessed_at"),
  ]);
  if (!r) notFound();
  const p = r.patient as { first_name: string; last_name: string; file_number: string };
  const pts = (ev ?? []).map((e, i) => ({ x: 20 + i * (360 / Math.max(1, (ev ?? []).length - 1 || 1)), y: 110 - e.barthel }));
  return (
    <>
      <PageHeader title={`Rééducation — ${fullName(p)}`} subtitle={`${p.file_number} · ${r.condition} · ${IMPAIRMENT[r.impairment]} · depuis le ${dateFr(r.started_on)}`} actions={<Link className="text-sm text-primary" href="/reeducation">← Rééducation</Link>} />
      {sp.ok === "barthel" && <div data-barthel-ok><Notice tone="ok">Indice de Barthel : {sp.score}/100 ({barthelLevel(Number(sp.score))}).</Notice></div>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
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
