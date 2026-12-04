import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Button, Card, Field, Input, Notice, PageHeader, Select, Stat, Textarea } from "@/components/ui";
import { PrintButton } from "@/components/print-button";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr } from "@/lib/format";
import { INDICATORS } from "@/lib/dashboards";
import { AXIS, CSTATUS, attainmentOf, contractScore, realised, type Obj } from "@/lib/contracts";
import { addObjective, evaluateContract, fillFromActivity, midyearReview, recordQuarter, removeObjective, saveMeans, signContract } from "../actions";

export const metadata = { title: "Contrat d'objectifs" };
const f1 = (v: number | null) => (v === null ? "—" : v.toLocaleString("fr-FR", { maximumFractionDigits: 1 }).replace(/[  ]/g, " "));

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await getStaff();
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: c } = await supabase.from("service_contracts").select("*, department:departments(name, pole, head_id, nurse_manager_id, head:profiles!departments_head_id_fkey(full_name)), head_signer:profiles!service_contracts_head_signed_by_fkey(full_name), director_signer:profiles!service_contracts_director_signed_by_fkey(full_name)").eq("id", id).maybeSingle();
  if (!c) notFound();
  const { data: o } = await supabase.from("service_contract_objectives").select("*").eq("contract_id", id).order("sort").order("axis");
  const os = (o ?? []) as Obj[];
  const dep = c.department as { name: string; pole: string | null; head_id: string | null; nurse_manager_id: string | null; head: { full_name: string } | null };
  const dir = can(staff, ["admin", "direction"]);
  const lead = staff.id === dep.head_id || staff.id === dep.nurse_manager_id;
  const draft = c.status === "brouillon", signed = c.status === "signe";
  const canSign = draft && os.length > 0 && ((staff.id === dep.head_id && !c.head_signed_at) || (dir && !c.director_signed_at && staff.id !== dep.head_id));
  const score = c.status === "evalue" ? c.final_score : contractScore(os);
  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title={`Contrat d'objectifs ${c.year} — ${dep.name}`} subtitle={`${dep.pole ?? ""} · chef de service : ${dep.head?.full_name ?? "non désigné"}`}
        actions={<><PrintButton /><Link className="text-sm text-primary print:hidden" href="/tableaux-de-bord/contrats">← Contrats</Link></>} />
      {sp.ok && <Notice tone="ok">Enregistré.</Notice>}
      {sp.calcul && <Notice tone="ok"><span data-calcul>{sp.calcul} relevé(s) calculé(s) depuis l&apos;activité du service (trimestres échus).</span></Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <div className="mb-4 grid gap-4 sm:grid-cols-4" data-contrat-stats>
        <Stat label="État" value={CSTATUS[c.status][0]} />
        <Stat label={c.status === "evalue" ? "Score final" : "Atteinte à date"} value={score === null ? "—" : `${score} %`} hint="moyenne pondérée, plafond 120 % par objectif" />
        <Stat label="Signature du chef de service" value={c.head_signed_at ? dateFr(c.head_signed_at) : "—"} hint={(c.head_signer as { full_name: string } | null)?.full_name} />
        <Stat label="Signature de la direction" value={c.director_signed_at ? dateFr(c.director_signed_at) : "—"} hint={(c.director_signer as { full_name: string } | null)?.full_name} />
      </div>
      {canSign && <form action={signContract.bind(null, id)} className="mb-4 print:hidden"><Button data-signer>Signer le contrat</Button></form>}
      {signed && (dir || lead) && os.some((x) => x.indicator_key) && <form action={fillFromActivity.bind(null, id)} className="mb-4 print:hidden"><Button variant="secondary" data-calculer>Calculer les relevés depuis l&apos;activité</Button></form>}
      {Object.entries(AXIS).map(([ax, label]) => { const xs = os.filter((x) => x.axis === ax); return xs.length ? (
        <Card key={ax} title={label} className="mb-4">
          <div className="space-y-2">{xs.map((x) => { const a = attainmentOf(x); return (
            <div key={x.id} className="rounded-lg border border-line p-2 text-sm" data-objectif={x.label}>
              <div className="flex flex-wrap items-center justify-between gap-2"><span><b>{x.label}</b> <span className="text-xs text-muted">poids {x.weight} · cible {f1(Number(x.target))} {x.unit ?? ""}{x.lower_is_better ? " (plafond)" : ""}{x.cumulative ? " sur l'année" : ""}{x.indicator_key ? " · calculé" : ""}</span></span>
                <span>réalisé <b data-realise>{f1(realised(x))}</b> {a !== null && <Badge tone={a >= 95 ? "ok" : a >= 80 ? "warn" : "danger"}>{a} %</Badge>}{draft && dir && <form action={removeObjective.bind(null, id, x.id)} className="ml-2 inline print:hidden"><button className="text-xs text-muted underline">retirer</button></form>}</span></div>
              {signed && (dir || lead) ? (
                <form action={recordQuarter.bind(null, id, x.id)} className="mt-1 flex flex-wrap items-center gap-2 print:hidden">{[1, 2, 3, 4].map((q) => <label key={q} className="text-xs">T{q} <input name={`q${q}`} defaultValue={x[`q${q}` as "q1"] ?? ""} className="w-24 rounded border border-line px-1" /></label>)}<button className="text-xs text-primary underline">Enregistrer les relevés</button></form>
              ) : <div className="mt-1 text-xs text-muted">{[1, 2, 3, 4].map((q) => `T${q} ${f1(x[`q${q}` as "q1"] === null ? null : Number(x[`q${q}` as "q1"]))}`).join(" · ")}</div>}
            </div>); })}</div>
        </Card>) : null; })}
      {draft && dir && (
        <Card title="Ajouter un objectif" className="mb-4 print:hidden">
          <form action={addObjective.bind(null, id)} className="grid gap-2 sm:grid-cols-4" data-form-objectif>
            <Field label="Axe"><Select name="axis">{Object.entries(AXIS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            <Field label="Indicateur calculé (facultatif)"><Select name="indicator_key" defaultValue=""><option value="">— saisi à la main —</option>{INDICATORS.map((i) => <option key={i.key} value={i.key}>{i.label}</option>)}</Select></Field>
            <Field label="Libellé"><Input name="label" /></Field><Field label="Cible"><Input name="target" required /></Field><Field label="Unité"><Input name="unit" /></Field>
            <Field label="Poids (1 à 10)"><Input name="weight" type="number" min={1} max={10} defaultValue={1} /></Field>
            <label className="flex items-end gap-1 text-sm"><input type="checkbox" name="lower_is_better" /> À ne pas dépasser</label><label className="flex items-end gap-1 text-sm"><input type="checkbox" name="cumulative" /> Cumulé sur l&apos;année</label>
            <div><Button>Ajouter</Button></div>
          </form>
        </Card>)}
      <Card title="Moyens accordés" className="mb-4">
        {draft && dir ? <form action={saveMeans.bind(null, id)} className="flex flex-col gap-2 print:hidden" data-form-moyens><Textarea name="means" rows={3} defaultValue={c.means ?? ""} /><div><Button variant="secondary">Enregistrer</Button></div></form> : <p className="whitespace-pre-wrap text-sm">{c.means ?? "—"}</p>}
      </Card>
      {(signed || c.midyear_review) && (
        <Card title="Revue à mi-parcours" className="mb-4">
          {signed && dir ? <form action={midyearReview.bind(null, id)} className="flex flex-col gap-2 print:hidden" data-form-revue><Textarea name="midyear_review" rows={3} defaultValue={c.midyear_review ?? ""} /><div><Button variant="secondary">Enregistrer la revue</Button></div></form> : <p className="text-sm">{c.midyear_review}</p>}
        </Card>)}
      {signed && dir && (
        <Card title="Évaluation finale" className="print:hidden">
          <form action={evaluateContract.bind(null, id)} className="flex flex-col gap-2" data-form-evaluation-contrat><Textarea name="final_comment" rows={3} placeholder="Appréciation de la direction" /><div><Button>Clore et évaluer le contrat</Button></div></form>
        </Card>)}
      {c.status === "evalue" && <Card title="Évaluation finale"><p className="text-sm" data-evaluation-finale>Score {c.final_score} % · {c.final_comment}</p></Card>}
    </div>
  );
}
