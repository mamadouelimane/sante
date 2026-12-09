import Link from "next/link";
import { Badge, Field, Input, LinkButton, Notice, PageHeader, Select, Stat, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { age, dateFr, dateTimeFr } from "@/lib/format";
import { CLOSE_ENROLLMENT, TRACE_METHOD, TRACE_OUTCOME, TRACE_SOURCE, traceLabel } from "@/lib/tracing";
import { recordTracing } from "./actions";

export const metadata = { title: "Perdus de vue" };
type D = { patient_id: string; source: string; ref_id: string; label: string; due_on: string; days_late: number; first_name: string; last_name: string; file_number: string; phone: string | null; address: string | null; last_action_at: string | null; last_outcome: string | null; attempts: number; visit_planned: string | null };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "medecin", "infirmier", "accueil", "direction"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const pediatric = sp.vue === "pediatrie";
  const src = pediatric ? "rendez_vous" : sp.source && TRACE_SOURCE[sp.source] ? sp.source : null;
  const [{ data: list, error }, { data: st }] = await Promise.all([supabase.rpc("defaulters", { p_min_days: pediatric || src === "rendez_vous" ? 0 : 7 }), supabase.rpc("tracing_stats", { p_days: 90 })]);
  const all = (list ?? []) as D[];
  const matched = src ? all.filter((d) => d.source === src) : all;
  const pediatricIds = pediatric ? [...new Set(matched.map((row) => row.patient_id))] : [];
  const { data: patients, error: patientsError } = pediatricIds.length
    ? await supabase.from("patients").select("id, birth_date").in("id", pediatricIds)
    : { data: [], error: null };
  const minors = new Set((patients ?? []).flatMap((patient) => {
    const years = age(patient.birth_date);
    return years !== null && years >= 0 && years < 18 ? [patient.id] : [];
  }));
  const rows = pediatric ? matched.filter((row) => minors.has(row.patient_id)) : matched;
  const s = (st ?? {}) as Record<string, number>;
  const write = can(staff, ["admin", "medecin", "infirmier", "accueil"]);
  const clinical = can(staff, ["admin", "medecin", "infirmier"]);
  const today = new Date().toISOString().slice(0, 10);
  const open = sp.relancer ? rows.find((r) => `${r.source}:${r.ref_id}` === sp.relancer) : null;
  const params = new URLSearchParams(pediatric ? { vue: "pediatrie" } : src ? { source: src } : {});
  const here = `/suivi-communautaire${params.size ? `?${params}` : ""}`;

  return (
    <>
      <PageHeader title={pediatric ? "Rendez-vous manqués en pédiatrie" : "Perdus de vue et relances"}
        subtitle={src === "rendez_vous" ? "Absences sans rendez-vous ultérieur" : "Patients en retard de 7 jours ou plus"}
        actions={<><LinkButton variant="secondary" href="/suivi-communautaire/agents">Agents communautaires</LinkButton><LinkButton variant="secondary" href="/suivi-communautaire/visites">Visites à domicile{s.visites_planifiees ? ` (${s.visites_planifiees})` : ""}</LinkButton></>} />
      {sp.ok && <Notice tone="ok">{sp.ok === "planifiee" ? "Visite à domicile planifiée : elle figure sur la feuille de route." : "Relance enregistrée."}</Notice>}
      {(sp.erreur || error) && <Notice tone="danger">{sp.erreur ?? error?.message}</Notice>}
      {patientsError && <Notice tone="danger">Le filtre pédiatrique est indisponible.</Notice>}
      {sp.relancer && !open && !error && !patientsError && <Notice tone="info">Ce rendez-vous ne figure plus dans la file de suivi.</Notice>}
      <div className="mb-6 grid gap-4 sm:grid-cols-4" data-stats>
        <Stat label="Dossiers à relancer" value={rows.length} />
        <Stat label="Relances (90 j)" value={s.relances ?? 0} hint={`${s.appels ?? 0} appels · ${s.sms ?? 0} SMS · ${s.visites ?? 0} visites`} />
        <Stat label="Patients joints" value={s.joints ?? 0} hint={`sur ${s.patients_relances ?? 0} patients relancés`} />
        <Stat label="Revenus aux soins sous 30 jours" value={s.retours_30j ?? 0} hint={s.patients_relances ? `${Math.round((100 * (s.retours_30j ?? 0)) / s.patients_relances)} % des patients relancés` : undefined} />
      </div>
      <div className="mb-3 flex flex-wrap gap-2 text-sm">
        <Link className={!src ? "font-semibold text-primary" : "text-muted"} href="/suivi-communautaire">Tous</Link>
        {Object.entries(TRACE_SOURCE).map(([k, l]) => <Link key={k} className={!pediatric && src === k ? "font-semibold text-primary" : "text-muted"} href={`/suivi-communautaire?source=${k}`}>{l}</Link>)}
        <Link className={pediatric ? "font-semibold text-primary" : "text-muted"} href="/suivi-communautaire?vue=pediatrie">Pédiatrie</Link>
      </div>

      {open && write && (
        <form action={recordTracing} className="mb-6 grid gap-3 rounded-lg border border-primary/30 bg-surface p-4 sm:grid-cols-4" data-relance>
          <input type="hidden" name="patient_id" value={open.patient_id} /><input type="hidden" name="source" value={open.source} /><input type="hidden" name="ref_id" value={open.ref_id} /><input type="hidden" name="from" value={here} />
          <p className="text-sm sm:col-span-4"><b>{open.last_name} {open.first_name}</b> · {open.file_number} · {traceLabel(open.source, open.label)} · {open.phone ?? "sans téléphone"}{open.address ? ` · ${open.address}` : ""}</p>
          <Field label="Moyen"><Select name="method" defaultValue={open.phone ? "appel" : "visite_domicile"}>{Object.entries(TRACE_METHOD).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
          <Field label="Résultat"><Select name="outcome" defaultValue=""><option value="">—</option>{Object.entries(TRACE_OUTCOME).map(([k, o]) => <option key={k} value={k}>{o.label}</option>)}</Select></Field>
          <Field label="Nouvel essai le"><Input type="date" name="next_attempt" min={today} /></Field>
          <Field label="Agent / relais communautaire"><Input name="agent_name" placeholder="Bajenu gox du quartier…" /></Field>
          <Field label="Notes" className="sm:col-span-3"><Input name="notes" /></Field>
          {clinical && open.source === "programme" && <label className="flex items-center gap-2 text-sm sm:col-span-4"><input type="checkbox" name="close" value="1" /> Clôturer l&apos;inscription au programme si le résultat est une sortie définitive ({Object.keys(CLOSE_ENROLLMENT).map((k) => TRACE_OUTCOME[k].label.toLowerCase()).join(", ")})</label>}
          <div className="flex flex-wrap items-end gap-2 sm:col-span-4">
            <Submit>Enregistrer la relance</Submit>
            <span className="text-sm text-muted">ou</span>
            <Input type="date" name="planned_on" min={today} className="w-40" aria-label="Date de la visite" />
            <Submit name="plan" value="1" variant="secondary">Planifier une visite à domicile</Submit>
            <Link className="text-sm text-primary" href={here}>Fermer</Link>
          </div>
        </form>
      )}

      <Table head={["Patient", "Motif", "Attendu le", "Retard", "Contact", "Dernière relance", ""]} empty="Aucun patient en retard : bravo !">
        {rows.map((d) => (
          <tr key={`${d.source}:${d.ref_id}`} data-perdu={d.file_number} data-source={d.source}>
            <Td><Link className="font-medium text-primary" href={`/patients/${d.patient_id}`}>{d.last_name} {d.first_name}</Link><span className="block text-xs text-muted">{d.file_number}</span></Td>
            <Td>{traceLabel(d.source, d.label)}</Td>
            <Td>{dateFr(d.due_on)}</Td>
            <Td><Badge tone={d.days_late > 60 ? "danger" : d.days_late > 30 ? "warn" : "info"}>{d.days_late} j</Badge></Td>
            <Td className="text-sm">{d.phone ?? "—"}{d.address ? <span className="block text-xs text-muted">{d.address}</span> : null}</Td>
            <Td className="text-sm">{d.last_action_at ? <><Badge tone={TRACE_OUTCOME[d.last_outcome ?? ""]?.tone}>{TRACE_OUTCOME[d.last_outcome ?? ""]?.label}</Badge><span className="block text-xs text-muted">{dateTimeFr(d.last_action_at)} · {d.attempts} relance(s)</span></> : <span className="text-muted">Aucune</span>}
              {d.visit_planned && <span className="block text-xs text-primary">Visite prévue le {dateFr(d.visit_planned)}</span>}</Td>
            <Td>{write && <Link className="text-primary" href={`/suivi-communautaire?${new URLSearchParams([...params, ["relancer", `${d.source}:${d.ref_id}`]])}`}>Relancer</Link>}</Td>
          </tr>
        ))}
      </Table>
    </>
  );
}
