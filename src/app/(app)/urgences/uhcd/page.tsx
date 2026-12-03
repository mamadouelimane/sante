import Link from "next/link";
import { Badge, Card, Field, Input, Notice, PageHeader, Select, Stat } from "@/components/ui";
import { Submit } from "@/components/submit";
import { AutoRefresh } from "@/components/auto-refresh";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr, fullName } from "@/lib/format";
import { ER_ROLES } from "@/lib/types";
import { orientPatient } from "../actions";
import { saveUhcd } from "./actions";

export const dynamic = "force-dynamic";
type Ob = { id: string; er_visit_id: string; started_at: string; ended_at: string | null; outcome: string | null;
  visit: { id: string; triage: number | null; complaint: string; box: string | null; patient: { first_name: string; last_name: string; file_number: string } | null } | null };
const dur = (ms: number) => { const m = Math.max(0, Math.round(ms / 60_000)); return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`; };
const OUT: Record<string, string> = { domicile: "retour à domicile", hospitalisation: "hospitalisation", transfert: "transfert", decede: "décès", parti_sans_soins: "parti sans avis" };

/**
 * Unité d'hospitalisation de courte durée : patients en observation, durée écoulée et restante face à la durée maximale fixée par
 * l'établissement, alerte avant l'échéance, décision (retour à domicile, hospitalisation, transfert), durées des 30 derniers jours.
 */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(ER_ROLES);
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: ob }, { data: set }] = await Promise.all([
    supabase.from("er_observations").select("id, er_visit_id, started_at, ended_at, outcome, visit:er_visits(id, triage, complaint, box, patient:patients(first_name, last_name, file_number))")
      .or(`ended_at.is.null,started_at.gte.${new Date(Date.now() - 30 * 86_400_000).toISOString()}`).order("started_at"),
    supabase.from("er_settings").select("uhcd_max_hours, uhcd_alert_hours").maybeSingle(),
  ]);
  const O = (ob ?? []) as unknown as Ob[], now = Date.now();
  const max = set?.uhcd_max_hours ?? null, alert = set?.uhcd_alert_hours ?? null;
  const open = O.filter((o) => !o.ended_at).map((o) => { const el = now - +new Date(o.started_at), left = max ? max * 3600_000 - el : null;
    return { o, el, left, level: left === null ? "none" : left <= 0 ? "over" : alert && left <= alert * 3600_000 ? "soon" : "ok" }; }).sort((a, b) => (a.left ?? 1e15) - (b.left ?? 1e15));
  const closed = O.filter((o) => o.ended_at), hrs = closed.map((o) => (+new Date(o.ended_at!) - +new Date(o.started_at)) / 3600_000).sort((a, b) => a - b);
  const doc = can(staff, ["admin", "medecin"]);
  return (
    <>
      <AutoRefresh seconds={60} />
      <PageHeader title="Unité d'hospitalisation de courte durée" subtitle={`${open.length} patient(s) en observation`} actions={<Link className="text-sm text-primary" href="/urgences">Urgences</Link>} />
      {sp.ok === "reglage" && <Notice tone="ok">Durées enregistrées.</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      {max === null && <Notice tone="info">Aucune durée maximale d&apos;observation n&apos;est fixée : renseignez celle de l&apos;établissement pour être alerté avant l&apos;échéance.</Notice>}
      <div className="mb-4 grid gap-3 sm:grid-cols-4" data-kpi>
        <Stat label="En observation" value={open.length} />
        <Stat label="Au-delà de la durée maximale" value={max === null ? "—" : open.filter((x) => x.level === "over").length} />
        <Stat label="Observations terminées (30 j)" value={closed.length} />
        <Stat label="Durée médiane (30 j)" value={hrs.length ? `${String(Math.round(hrs[Math.floor(hrs.length / 2)] * 10) / 10).replace(".", ",")} h` : "—"} />
      </div>
      {!open.length ? <Notice tone="info">Aucun patient en observation. Un patient passe en observation depuis sa fiche aux urgences.</Notice> : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3" data-uhcd>{open.map(({ o, el, left, level }) => (
          <article key={o.id} className={`rounded-[var(--radius-card)] border-2 bg-surface p-4 text-sm ${level === "over" ? "border-danger" : level === "soon" ? "border-warn" : "border-line"}`} data-observation={o.er_visit_id}>
            <header className="flex items-start justify-between gap-2">
              <Link className="font-semibold" href={`/urgences/${o.er_visit_id}`}>{o.visit?.patient ? fullName(o.visit.patient) : "Patient"}</Link>
              {o.visit?.triage && <Badge tone={o.visit.triage <= 2 ? "danger" : o.visit.triage === 3 ? "warn" : "info"}>Tri {o.visit.triage}</Badge>}
            </header>
            <p className="text-xs text-muted">{o.visit?.complaint}{o.visit?.box ? ` · ${o.visit.box}` : ""}</p>
            <p className="mt-1" data-duree>En observation depuis {dur(el)}{left !== null ? (left > 0 ? ` · reste ${dur(left)}` : ` · dépassement de ${dur(-left)}`) : ""}</p>
            {level === "over" && <p className="font-semibold text-danger" data-alerte>Durée maximale dépassée : décision à prendre</p>}
            {level === "soon" && <p className="font-semibold text-warn" data-alerte>Échéance proche : préparer la décision</p>}
            {doc && (
              <form action={orientPatient.bind(null, o.er_visit_id)} className="mt-2 flex flex-wrap gap-2" data-decision>
                <Select name="orientation" defaultValue="domicile" className="w-44"><option value="domicile">Retour à domicile</option><option value="hospitalisation">Hospitaliser</option><option value="transfert">Transfert</option></Select>
                <Submit variant="secondary" className="px-2 py-1" pendingText="…">Décider</Submit>
              </form>)}
          </article>))}</div>)}
      {closed.length > 0 && (
        <Card title="Observations terminées (30 jours)" className="mt-4">
          <ul className="text-sm" data-terminees>{closed.slice(-20).reverse().map((o) => <li key={o.id}>{o.visit?.patient ? fullName(o.visit.patient) : ""} · {dateTimeFr(o.started_at)} · {dur(+new Date(o.ended_at!) - +new Date(o.started_at))} · {OUT[o.outcome ?? ""] ?? o.outcome}</li>)}</ul>
        </Card>)}
      {can(staff, ["admin", "medecin", "direction"]) && (
        <Card title="Durées fixées par l'établissement" className="mt-4 max-w-xl">
          <form action={saveUhcd} className="grid grid-cols-2 gap-2" data-form-uhcd>
            <Field label="Durée maximale d'observation (h)"><Input name="max_hours" type="number" defaultValue={max ?? ""} /></Field>
            <Field label="Alerter avant l'échéance (h)"><Input name="alert_hours" type="number" defaultValue={alert ?? ""} /></Field>
            <div className="col-span-2"><Submit variant="secondary">Enregistrer</Submit></div>
          </form>
        </Card>)}
    </>
  );
}
