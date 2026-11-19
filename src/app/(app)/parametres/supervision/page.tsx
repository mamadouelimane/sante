import Link from "next/link";
import { Badge, Card, Field, Input, Notice, Select, Stat, Table, Td, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr } from "@/lib/format";
import { runChecks } from "@/lib/health";
import { addIncidentUpdate, createIncident } from "./actions";

export const metadata = { title: "Supervision" };
type Sup = { erreurs_24h: number; erreurs_7j: number; top_erreurs: { path: string; message: string; n: number; dernier: string }[]; activite_24h: number; utilisateurs_24h: number;
  activite_par_heure: number[]; volumes: Record<string, number>; comptes_actifs: number };
const STATUS: Record<string, string> = { prevu: "Maintenance prévue", enquete: "En cours d'analyse", identifie: "Cause identifiée", surveillance: "Sous surveillance", resolu: "Résolu" };
const COMPONENTS = ["Application web", "Base de données", "Connexion du personnel", "Paiement mobile", "Interopérabilité (FHIR, DHIS2)"];
const OK: Record<string, string> = { incident: "Incident publié sur la page d'état.", maj: "Mise à jour publiée." };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const supabase = await createClient();
  const [live, { data: sup }, { data: st }, { data: op }, { data: inc }] = await Promise.all([
    runChecks("page"),
    supabase.rpc("clinic_supervision"),
    supabase.rpc("platform_status", { p_days: 30 }),
    supabase.rpc("is_platform_operator"),
    supabase.from("platform_incidents").select("id, title, severity, status, started_at, resolved_at").order("started_at", { ascending: false }).limit(10),
  ]);
  const s = sup as Sup;
  const p = st as { dispo_90j: number | null; latence_24h: number | null; mesures_24h: number } | null;
  const max = Math.max(1, ...(s?.activite_par_heure ?? [0]));
  return (
    <div className="flex flex-col gap-4">
      {sp.ok && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted">État du service en direct, erreurs rencontrées par vos équipes et activité de l&apos;établissement.</p>
        <Link className="rounded-lg border border-line bg-white px-3 py-2 text-sm font-semibold" href="/etat" target="_blank">Page d&apos;état publique</Link>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4" data-supervision>
        <Stat label="Service" value={<span data-statut={live.status} className={live.status === "ok" ? "text-ok" : "text-danger"}>{live.status === "ok" ? "Opérationnel" : live.status === "degrade" ? "Perturbé" : "En panne"}</span>} hint={`Base : ${live.db_ms} ms · version ${live.version}`} />
        <Stat label="Disponibilité (30 j)" value={p?.dispo_90j !== null && p?.dispo_90j !== undefined ? `${String(p.dispo_90j).replace(".", ",")} %` : "—"} hint={`${p?.mesures_24h ?? 0} mesures en 24 h`} />
        <Stat label="Erreurs affichées (24 h)" value={<span data-erreurs={s?.erreurs_24h}>{s?.erreurs_24h ?? 0}</span>} hint={`${s?.erreurs_7j ?? 0} sur 7 jours`} />
        <Stat label="Activité (24 h)" value={s?.activite_24h ?? 0} hint={`${s?.utilisateurs_24h ?? 0} utilisateurs · ${s?.comptes_actifs ?? 0} comptes actifs`} />
      </div>
      <Card title="Activité enregistrée par heure (24 h)">
        <div className="flex h-24 items-end gap-0.5">
          {(s?.activite_par_heure ?? []).map((n, h) => <div key={h} className="flex-1 rounded-t bg-primary/70" title={`${h} h : ${n}`} style={{ height: `${(n / max) * 100}%`, minHeight: n ? 2 : 0 }} />)}
        </div>
        <div className="mt-1 flex justify-between text-xs text-muted"><span>0 h</span><span>12 h</span><span>23 h</span></div>
      </Card>
      <Card title="Erreurs des 7 derniers jours">
        <Table head={["Page", "Message", "Occurrences", "Dernière"]} empty="Aucune erreur affichée à vos équipes.">
          {(s?.top_erreurs ?? []).map((e, k) => <tr key={k} data-erreur-ligne><Td className="font-mono text-xs">{e.path}</Td><Td className="text-sm">{e.message}</Td><Td>{e.n}</Td><Td className="text-sm">{dateTimeFr(e.dernier)}</Td></tr>)}
        </Table>
      </Card>
      <Card title="Volumes">
        <div className="grid grid-cols-2 gap-3 text-sm md:grid-cols-4">
          {Object.entries(s?.volumes ?? {}).map(([k, v]) => <div key={k}><div className="text-muted">{{ patients: "Patients", consultations: "Consultations", factures: "Factures", journal: "Lignes du journal" }[k] ?? k}</div><div className="text-lg font-semibold tabular-nums">{v.toLocaleString("fr-FR")}</div></div>)}
        </div>
      </Card>
      <Card title="Incidents de la plateforme">
        <Table head={["Incident", "Gravité", "Statut", "Début", ""]} empty="Aucun incident.">
          {(inc ?? []).map((i) => (
            <tr key={i.id} data-incident-admin={i.status}>
              <Td className="font-semibold">{i.title}</Td><Td>{i.severity}</Td><Td><Badge tone={i.resolved_at ? "ok" : "warn"}>{STATUS[i.status]}</Badge></Td><Td className="text-sm">{dateTimeFr(i.started_at)}</Td>
              <Td>{op && !i.resolved_at && (
                <form action={addIncidentUpdate.bind(null, i.id)} className="flex flex-wrap gap-1">
                  <Select name="status" defaultValue="surveillance" className="py-1 text-xs">{Object.entries(STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
                  <Input name="message" required placeholder="Message aux utilisateurs" className="py-1 text-xs" />
                  <Submit variant="secondary" className="px-2 py-1 text-xs">Publier</Submit>
                </form>
              )}</Td>
            </tr>
          ))}
        </Table>
        {op ? (
          <form action={createIncident} className="mt-4 grid gap-3 border-t border-line pt-4 sm:grid-cols-2" data-form-incident>
            <Field label="Titre" className="sm:col-span-2"><Input name="title" required placeholder="Lenteurs à l'ouverture des dossiers" /></Field>
            <Field label="Gravité"><Select name="severity" defaultValue="mineur"><option value="maintenance">Maintenance prévue</option><option value="mineur">Perturbation mineure</option><option value="majeur">Perturbation majeure</option><option value="critique">Panne</option></Select></Field>
            <Field label="Statut"><Select name="status" defaultValue="enquete">{Object.entries(STATUS).filter(([k]) => k !== "resolu").map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
            <Field label="Début (vide = maintenant)"><Input type="datetime-local" name="started_at" /></Field>
            <div className="flex flex-wrap items-end gap-3 text-sm">{COMPONENTS.map((c) => <label key={c} className="flex items-center gap-1"><input type="checkbox" name="components" value={c} /> {c}</label>)}</div>
            <Field label="Message aux utilisateurs" className="sm:col-span-2"><Textarea name="message" required className="min-h-16" /></Field>
            <div><Submit>Publier l&apos;incident</Submit></div>
          </form>
        ) : <p className="mt-3 text-xs text-muted">La publication des incidents est réservée aux opérateurs de la plateforme.</p>}
      </Card>
      <Card title="Surveillance externe">
        <p className="text-sm">Branchez un service de surveillance gratuit (UptimeRobot, Better Stack…) sur <code className="rounded bg-bg px-1">/api/sante</code> toutes les 5 minutes : la réponse est 503 en cas de panne, et chaque appel alimente la disponibilité affichée sur la page d&apos;état.</p>
      </Card>
    </div>
  );
}
