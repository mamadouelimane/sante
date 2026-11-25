import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, Field, Input, LinkButton, Notice, PageHeader, Select, Table, Td, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr, fullName, timeFr } from "@/lib/format";
import { ACUITY, ACUITY_HOURS, ACUITY_LABEL, ALERT_OUTCOME, ALERT_SOURCE, DEVICE, FLUID_KIND, LEVEL_TONE, SBAR_URGENCY, SCALES } from "@/lib/care-safety";
import { addDevice, addFluid, answerSbar, checkDevice, declareCareEvent, removeDevice, saveAcuity, saveAssessment, sendSbar } from "../../../soins/safety-actions";

export const metadata = { title: "Sécurité des soins" };
export const dynamic = "force-dynamic";
const OK: Record<string, string> = { evaluation: "Évaluation enregistrée.", bilan: "Entrée du bilan enregistrée.", dispositif: "Dispositif enregistré.", controle: "Contrôle du jour enregistré.",
  retrait: "Retrait enregistré.", sbar: "Appel SBAR transmis.", reponse: "Réponse enregistrée.", charge: "Charge en soins enregistrée.", evenement: "Événement déclaré au service qualité." };
const local = (d = new Date()) => d.toISOString().slice(0, 16);
const dayMs = 864e5;

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const { id } = await params; const sp = await searchParams;
  const staff = await requireRole(["admin", "medecin", "infirmier", "direction", "qualite"]);
  const write = can(staff, ["admin", "medecin", "infirmier"]), doctor = can(staff, ["admin", "medecin"]);
  const supabase = await createClient();
  const { data: a } = await supabase.from("admissions").select("id, status, admitted_at, ward:wards(name), bed:beds(number), patient:patients(id, first_name, last_name, file_number)").eq("id", id).maybeSingle();
  if (!a) notFound();
  const p = a.patient as unknown as { id: string; first_name: string; last_name: string; file_number: string };
  const since = new Date(Date.now() - dayMs).toISOString();
  const today = new Date().toISOString().slice(0, 10);
  const [{ data: assess }, { data: fluids }, { data: devices }, { data: sbars }, { data: acuity }, { data: alerts }, { data: doctors }] = await Promise.all([
    supabase.from("risk_assessments").select("kind, score, level, assessed_at, who:profiles(full_name)").eq("admission_id", id).order("assessed_at", { ascending: false }),
    supabase.from("fluid_entries").select("id, at, direction, kind, volume_ml, note").eq("admission_id", id).gte("at", since).order("at"),
    supabase.from("invasive_devices").select("id, kind, site, inserted_at, removed_at, removed_reason, checks:device_checks(checked_on, still_needed, site_ok, dressing_ok, note)").eq("admission_id", id).order("inserted_at"),
    supabase.from("sbar_calls").select("*, from:profiles!sbar_calls_created_by_fkey(full_name), to:profiles!sbar_calls_to_user_fkey(full_name)").eq("admission_id", id).order("created_at", { ascending: false }).limit(10),
    supabase.from("acuity_scores").select("*").eq("admission_id", id).order("scored_on", { ascending: false }).limit(1),
    supabase.from("deterioration_alerts").select("id, source, score, level, triggered_at, acknowledged_at, reviewed_at, outcome, plan, status").eq("admission_id", id).order("triggered_at", { ascending: false }).limit(10),
    supabase.from("profiles").select("id, full_name").eq("active", true).or("role.eq.medecin,extra_roles.cs.{medecin}").order("full_name"),
  ]);
  const latest = new Map<string, { score: number; level: string; assessed_at: string; who: { full_name: string } | null }>();
  for (const r of (assess ?? []) as unknown as { kind: string; score: number; level: string; assessed_at: string; who: { full_name: string } | null }[]) if (!latest.has(r.kind)) latest.set(r.kind, r);
  const inTot = (fluids ?? []).filter((x) => x.direction === "entree").reduce((s, x) => s + x.volume_ml, 0);
  const outTot = (fluids ?? []).filter((x) => x.direction === "sortie").reduce((s, x) => s + x.volume_ml, 0);
  const ac = acuity?.[0];
  const open = a.status === "en_cours";
  return (
    <>
      <PageHeader title={`Sécurité des soins — ${fullName(p)}`} subtitle={`${p.file_number} · ${(a.ward as unknown as { name: string } | null)?.name ?? ""} · lit ${(a.bed as unknown as { number: string } | null)?.number ?? "—"} · admis le ${dateTimeFr(a.admitted_at)}`}
        actions={<><LinkButton variant="secondary" href={`/chevet/${id}`}>Chevet</LinkButton><LinkButton variant="secondary" href={`/admissions/${id}`}>Séjour</LinkButton></>} />
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}

      {(alerts ?? []).length > 0 && (
        <Card title="Alertes de détérioration" className="mb-6">
          <Table head={["Déclenchée", "Score", "Prise en charge", "Examen médical", "Décision"]}>
            {(alerts ?? []).map((x) => (
              <tr key={x.id} data-alert-row={x.status}><Td className="text-sm">{dateTimeFr(x.triggered_at)}</Td><Td><Badge tone={x.level === "eleve" ? "danger" : "warn"}>{ALERT_SOURCE[x.source]} {x.score}</Badge></Td>
                <Td className="text-sm">{x.acknowledged_at ? `${Math.round((+new Date(x.acknowledged_at) - +new Date(x.triggered_at)) / 60e3)} min` : <Link className="text-primary" href="/soins/alertes">En attente</Link>}</Td>
                <Td className="text-sm">{x.reviewed_at ? timeFr(x.reviewed_at) : "—"}</Td><Td className="text-sm">{x.outcome ? `${ALERT_OUTCOME[x.outcome]} · ${x.plan}` : "—"}</Td></tr>))}
          </Table>
        </Card>)}

      <h2 className="mb-3 text-lg font-semibold">Évaluations des risques</h2>
      <div className="mb-6 grid gap-4 lg:grid-cols-2">
        {Object.values(SCALES).map((s) => { const l = latest.get(s.key); return (
          <Card key={s.key} title={s.label} actions={l ? <Badge tone={LEVEL_TONE[l.level]}><span data-assess={`${s.key}:${l.level}`}>{s.level[l.level]} ({l.score})</span></Badge> : <Badge tone="warn">À évaluer</Badge>}>
            {l && <p className="mb-2 text-xs text-muted">Dernière évaluation le {dateTimeFr(l.assessed_at)}{l.who ? ` par ${l.who.full_name}` : ""}.</p>}
            {write && open && (
              <details id={s.key} open={!l}><summary className="cursor-pointer text-sm font-semibold text-primary">{l ? "Réévaluer" : "Évaluer"}</summary>
                <form action={saveAssessment.bind(null, id, s.key)} className="mt-2 grid gap-2 sm:grid-cols-2" data-scale={s.key}>
                  {s.items.map((it) => <Field key={it.key} label={it.label}><Select name={it.key} defaultValue="">{[<option key="" value="">—</option>, ...it.options.map(([v, lbl]) => <option key={v} value={v}>{lbl} ({v})</option>)]}</Select></Field>)}
                  <div className="sm:col-span-2"><Submit variant="secondary">Enregistrer</Submit><span className="ml-2 text-xs text-muted">{s.help}</span></div>
                </form>
              </details>)}
          </Card>); })}
      </div>

      <div className="mb-6 grid gap-6 xl:grid-cols-2">
        <Card title="Bilan entrées et sorties (24 h)">
          <div className="mb-3 flex flex-wrap gap-2 text-sm" data-bilan={inTot - outTot}>
            <Badge tone="info">Entrées {inTot} ml</Badge><Badge tone="info">Sorties {outTot} ml</Badge>
            <Badge tone={Math.abs(inTot - outTot) > 1500 ? "danger" : "ok"}>Bilan {inTot - outTot >= 0 ? "+" : ""}{inTot - outTot} ml</Badge>
          </div>
          <Table head={["Heure", "Type", "Volume"]} empty="Aucune entrée sur 24 h.">
            {(fluids ?? []).map((x) => <tr key={x.id}><Td className="text-sm">{timeFr(x.at)}</Td><Td className="text-sm">{FLUID_KIND[x.kind].label}{x.note ? ` · ${x.note}` : ""}</Td><Td className={x.direction === "sortie" ? "text-warn" : ""}>{x.direction === "sortie" ? "-" : "+"}{x.volume_ml} ml</Td></tr>)}
          </Table>
          {write && open && (
            <form action={addFluid.bind(null, id)} className="mt-3 flex flex-wrap items-end gap-2" data-fluid-form>
              <Field label="Heure"><Input type="datetime-local" name="at" defaultValue={local()} /></Field>
              <Field label="Type"><Select name="kind" defaultValue="perfusion"><optgroup label="Entrées">{Object.entries(FLUID_KIND).filter(([, v]) => v.dir === "entree").map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</optgroup><optgroup label="Sorties">{Object.entries(FLUID_KIND).filter(([, v]) => v.dir === "sortie").map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</optgroup></Select></Field>
              <Field label="Volume (ml)"><Input name="volume" inputMode="numeric" required className="w-24" /></Field>
              <Field label="Précision"><Input name="note" /></Field>
              <Submit variant="secondary">Ajouter</Submit>
            </form>)}
        </Card>

        <Card title="Dispositifs invasifs">
          <ul className="flex flex-col gap-3" data-devices>{((devices ?? []) as unknown as { id: string; kind: string; site: string | null; inserted_at: string; removed_at: string | null; removed_reason: string | null; checks: { checked_on: string; still_needed: boolean; site_ok: boolean; dressing_ok: boolean; note: string | null }[] }[]).map((d) => {
            const daysIn = Math.floor((+(d.removed_at ? new Date(d.removed_at) : new Date()) - +new Date(d.inserted_at)) / dayMs);
            const max = DEVICE[d.kind].maxDays;
            const checkedToday = d.checks.find((c) => c.checked_on === today);
            const over = !d.removed_at && max !== null && daysIn >= max;
            return (
              <li key={d.id} className={`rounded-lg border p-2 ${over ? "border-danger" : "border-line"}`} data-device={d.kind}>
                <div className="flex flex-wrap items-center gap-2 text-sm"><b>{DEVICE[d.kind].label}</b>{d.site && <span>· {d.site}</span>}<Badge tone={over ? "danger" : "neutral"}>J{daysIn}{max ? ` / ${max}` : ""}</Badge>
                  {d.removed_at ? <Badge tone="ok">Retiré : {d.removed_reason}</Badge> : checkedToday ? <Badge tone={checkedToday.still_needed ? "ok" : "warn"}>Contrôlé aujourd&apos;hui{checkedToday.still_needed ? "" : " : à retirer"}</Badge> : <Badge tone="warn" ><span data-device-due>Contrôle du jour à faire</span></Badge>}</div>
                {over && <p className="text-xs text-danger">Durée dépassée : retirer ou justifier le maintien.</p>}
                {write && !d.removed_at && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    <form action={checkDevice.bind(null, id, d.id)} className="flex flex-wrap items-center gap-2 text-xs" data-device-check>
                      <label><input type="checkbox" name="needed" value="1" defaultChecked /> Toujours nécessaire</label>
                      <label><input type="checkbox" name="site_ok" value="1" defaultChecked /> Point d&apos;insertion sain</label>
                      <label><input type="checkbox" name="dressing_ok" value="1" defaultChecked /> Pansement propre</label>
                      <Input name="note" placeholder="Anomalie" className="h-8 w-40 text-xs" aria-label="Anomalie" />
                      <Submit variant="secondary" className="h-8 px-2 py-0 text-xs">Contrôle du jour</Submit>
                    </form>
                    <form action={removeDevice.bind(null, id, d.id)} className="flex gap-1"><Input name="reason" placeholder="Motif du retrait" className="h-8 w-40 text-xs" aria-label="Motif du retrait" /><Submit variant="ghost" className="h-8 px-2 py-0 text-xs">Retirer</Submit></form>
                  </div>)}
              </li>);
          })}</ul>
          {(devices ?? []).length === 0 && <p className="text-sm text-muted">Aucun dispositif.</p>}
          {write && open && (
            <form action={addDevice.bind(null, id)} className="mt-3 flex flex-wrap items-end gap-2 border-t border-line pt-3" data-device-form>
              <Field label="Dispositif"><Select name="kind" defaultValue="kt_peripherique">{Object.entries(DEVICE).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select></Field>
              <Field label="Site"><Input name="site" placeholder="Avant-bras gauche" /></Field>
              <Field label="Posé le"><Input type="datetime-local" name="inserted_at" defaultValue={local()} /></Field>
              <Submit variant="secondary">Enregistrer la pose</Submit>
            </form>)}
        </Card>
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <Card title="Appels au médecin (SBAR)">
          <ul className="mb-3 flex flex-col gap-2 text-sm" data-sbar-list>{((sbars ?? []) as unknown as { id: string; urgency: string; situation: string; background: string; assessment: string; recommendation: string; created_at: string; answered_at: string | null; answer: string | null; to_user: string | null; from: { full_name: string } | null; to: { full_name: string } | null }[]).map((c) => (
            <li key={c.id} className="rounded-lg border border-line p-2" data-sbar={c.answered_at ? "repondu" : "attente"}>
              <div className="flex flex-wrap gap-2"><Badge tone={SBAR_URGENCY[c.urgency].tone}>{SBAR_URGENCY[c.urgency].label}</Badge><span className="text-xs text-muted">{dateTimeFr(c.created_at)} · {c.from?.full_name} → {c.to?.full_name ?? "médecin de garde"}</span></div>
              <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-2 text-xs"><dt className="font-bold">S</dt><dd>{c.situation}</dd><dt className="font-bold">B</dt><dd>{c.background}</dd><dt className="font-bold">A</dt><dd>{c.assessment}</dd><dt className="font-bold">R</dt><dd>{c.recommendation}</dd></dl>
              {c.answered_at ? <p className="mt-1 text-xs"><b>Réponse :</b> {c.answer}</p> : doctor && (
                <form action={answerSbar.bind(null, id, c.id)} className="mt-1 flex gap-1" data-sbar-answer><Input name="answer" placeholder="Conduite à tenir" className="h-8 flex-1 text-xs" aria-label="Conduite à tenir" /><Submit className="h-8 px-2 py-0 text-xs">Répondre</Submit></form>)}
            </li>))}</ul>
          {write && open && (
            <form action={sendSbar.bind(null, id)} className="grid gap-2 sm:grid-cols-2" data-sbar-form>
              <Field label="Médecin appelé"><Select name="to_user" defaultValue=""><option value="">Médecin de garde</option>{(doctors ?? []).map((d) => <option key={d.id} value={d.id}>{d.full_name}</option>)}</Select></Field>
              <Field label="Urgence"><Select name="urgency" defaultValue="normale">{Object.entries(SBAR_URGENCY).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select></Field>
              <Field label="S : situation (ce qui se passe maintenant)" className="sm:col-span-2"><Input name="situation" required /></Field>
              <Field label="B : contexte (motif d'hospitalisation, antécédents, traitements)" className="sm:col-span-2"><Textarea name="background" rows={2} required /></Field>
              <Field label="A : évaluation (constantes, ce que vous pensez)" className="sm:col-span-2"><Input name="assessment" required /></Field>
              <Field label="R : demande (venir voir, prescrire, transférer)" className="sm:col-span-2"><Input name="recommendation" required /></Field>
              <div className="sm:col-span-2"><Submit>Transmettre l&apos;appel</Submit></div>
            </form>)}
        </Card>
        <div className="flex flex-col gap-4">
          <Card title="Charge en soins (aujourd'hui)" actions={ac ? <Badge tone={ac.level >= 3 ? "warn" : "info"}><span data-acuity={ac.level}>Niveau {ac.level} · {ACUITY_LABEL[ac.level]}</span></Badge> : <Badge tone="neutral">Non évaluée</Badge>}>
            {ac && <p className="mb-2 text-xs text-muted">{ACUITY_HOURS[ac.level]} h de soins infirmiers sur 24 h ({ac.scored_on === today ? "aujourd'hui" : `le ${ac.scored_on}`}).</p>}
            {write && open && (
              <form action={saveAcuity.bind(null, id)} className="grid gap-2" data-acuity-form>
                {ACUITY.map((c) => <Field key={c.key} label={c.label}><Select name={c.key} defaultValue={ac?.scored_on === today ? String(ac[c.key]) : "1"}>{c.options.map((o, k) => <option key={k} value={k + 1}>{k + 1} · {o}</option>)}</Select></Field>)}
                <Submit variant="secondary">Enregistrer</Submit>
              </form>)}
          </Card>
          {write && (
            <Card title="Déclarer un événement indésirable lié aux soins">
              <form action={declareCareEvent.bind(null, id, p.id)} className="flex flex-col gap-2" data-event-form>
                <Field label="Type"><Select name="category" defaultValue="chute"><option value="chute">Chute</option><option value="escarre">Escarre</option><option value="medicament">Erreur médicamenteuse</option><option value="infection">Infection associée aux soins</option><option value="identitovigilance">Erreur d&apos;identité</option><option value="soins">Autre événement de soins</option></Select></Field>
                <Field label="Gravité"><Select name="severity" defaultValue="2"><option value="1">1 · Mineure</option><option value="2">2 · Significative</option><option value="3">3 · Majeure</option><option value="4">4 · Critique</option><option value="5">5 · Catastrophique</option></Select></Field>
                <Field label="Description"><Textarea name="description" rows={2} required /></Field>
                <Field label="Mesures immédiates"><Input name="actions" /></Field>
                <Submit variant="secondary">Déclarer</Submit>
              </form>
              <p className="mt-2 text-xs text-muted">La déclaration part au service qualité (module Qualité), avec le patient et le service.</p>
            </Card>)}
        </div>
      </div>
    </>
  );
}
