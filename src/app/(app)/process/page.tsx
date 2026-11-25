import Link from "next/link";
import { Card, Field, Input, Notice, PageHeader, Select } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { PROCESS_KIND, QUALITY_EDITORS, indicatorState } from "@/lib/process";
import { ProcessNav } from "./nav";
import { saveProcess } from "./actions";

export const metadata = { title: "Cartographie des processus" };
type Proc = { id: string; code: string; name: string; kind: string; pilot: { full_name: string } | null };
const DOT = { ok: "bg-ok", warn: "bg-warn", danger: "bg-danger", neutral: "bg-line-strong" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await getStaff();
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: procs }, { data: inds }, { data: meas }, { data: risks }, { data: docs }, { data: unread }, { data: people }] = await Promise.all([
    supabase.from("processes").select("id, code, name, kind, pilot:profiles(full_name)").eq("active", true).order("sort").order("code"),
    supabase.from("process_indicators").select("id, process_id, target, better"),
    supabase.from("process_measures").select("indicator_id, period, value").order("period", { ascending: false }).limit(2000),
    supabase.from("process_risks").select("process_id, criticity, status"),
    supabase.from("qdocs").select("process_id, current_version_id"),
    supabase.rpc("my_unread_qdocs"),
    can(staff, QUALITY_EDITORS) ? supabase.from("profiles").select("id, full_name").eq("active", true).order("full_name").limit(500) : Promise.resolve({ data: [] }),
  ]);
  const last = new Map<string, number>();
  for (const m of meas ?? []) if (!last.has(m.indicator_id)) last.set(m.indicator_id, Number(m.value));
  const list = (procs ?? []) as unknown as Proc[];
  const tile = (p: Proc) => {
    const states = (inds ?? []).filter((i) => i.process_id === p.id).map((i) => indicatorState(last.get(i.id), i.target === null ? null : Number(i.target), i.better));
    const hot = (risks ?? []).filter((r) => r.process_id === p.id && r.status === "a_traiter" && r.criticity >= 8).length;
    const nd = (docs ?? []).filter((d) => d.process_id === p.id && d.current_version_id).length;
    return (
      <Link key={p.id} href={`/process/${p.id}`} data-process={p.code}
        className="group flex min-h-[112px] flex-col rounded-[14px] border border-line bg-surface p-3 transition hover:border-primary/50 hover:shadow-[0_6px_20px_rgba(10,25,20,.08)]">
        <div className="flex items-start justify-between gap-2"><span className="rounded-md bg-bg px-1.5 py-0.5 text-xs font-bold tabular-nums text-ink-2">{p.code}</span>
          <span className="flex gap-1" aria-label="État des indicateurs">{states.map((s, i) => <span key={i} className={`h-2.5 w-2.5 rounded-full ${DOT[s]}`} />)}</span></div>
        <div className="mt-2 font-semibold leading-snug group-hover:text-primary">{p.name}</div>
        <div className="mt-auto pt-2 text-xs text-muted">{p.pilot?.full_name ?? "Pilote à désigner"}{nd ? ` · ${nd} doc.` : ""}{hot ? <span className="font-semibold text-danger"> · {hot} risque{hot > 1 ? "s" : ""} élevé{hot > 1 ? "s" : ""}</span> : ""}</div>
      </Link>);
  };
  const band = (k: string) => list.filter((p) => p.kind === k);
  return (
    <>
      <PageHeader title="Cartographie des processus" subtitle="Comment l'établissement fonctionne : qui pilote quoi, avec quels indicateurs, risques et procédures" />
      <ProcessNav current="/process" unread={(unread ?? []).length} />
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="flex flex-col gap-4" data-cartographie>
        <section className="rounded-[var(--radius-card)] border border-line bg-[#eef4f1] p-4">
          <h2 className="mb-3 text-sm font-semibold text-ink-2">{PROCESS_KIND.pilotage.label} · <span className="font-normal text-muted">{PROCESS_KIND.pilotage.hint}</span></h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{band("pilotage").map(tile)}</div>
        </section>
        <section className="relative rounded-[var(--radius-card)] border border-primary/30 bg-surface p-4">
          <h2 className="mb-3 text-sm font-semibold text-ink-2">{PROCESS_KIND.realisation.label} · <span className="font-normal text-muted">{PROCESS_KIND.realisation.hint}</span></h2>
          <div className="grid items-stretch gap-3 lg:grid-cols-[110px_minmax(0,1fr)_110px]">
            <div className="hidden items-center justify-center rounded-[14px] bg-primary/10 p-3 text-center text-sm font-semibold text-primary lg:flex">Besoins du patient</div>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{band("realisation").map(tile)}</div>
            <div className="hidden items-center justify-center rounded-[14px] bg-primary p-3 text-center text-sm font-semibold text-white lg:flex">Patient pris en charge</div>
          </div>
        </section>
        <section className="rounded-[var(--radius-card)] border border-line bg-[#f4f1ea]/60 p-4">
          <h2 className="mb-3 text-sm font-semibold text-ink-2">{PROCESS_KIND.support.label} · <span className="font-normal text-muted">{PROCESS_KIND.support.hint}</span></h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">{band("support").map(tile)}</div>
        </section>
        <p className="flex flex-wrap items-center gap-4 text-xs text-muted"><span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-ok" /> indicateur à la cible</span>
          <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-warn" /> proche de la cible</span><span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-danger" /> hors cible</span>
          <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-line-strong" /> pas de mesure</span></p>
      </div>
      {can(staff, QUALITY_EDITORS) && (
        <Card title="Ajouter un processus" className="mt-6">
          <form action={saveProcess.bind(null, null)} className="grid gap-3 sm:grid-cols-[100px_2fr_1fr_1.5fr_auto]">
            <Field label="Code"><Input name="code" required placeholder="R9" /></Field>
            <Field label="Nom"><Input name="name" required /></Field>
            <Field label="Type"><Select name="kind">{Object.entries(PROCESS_KIND).map(([k, v]) => <option key={k} value={k}>{v.label.replace("Processus ", "")}</option>)}</Select></Field>
            <Field label="Pilote"><Select name="pilot_id"><option value="">—</option>{(people ?? []).map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}</Select></Field>
            <div className="flex items-end"><Submit variant="secondary">Ajouter</Submit></div>
          </form>
        </Card>)}
    </>
  );
}
