import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, Field, Input, Notice, PageHeader, Select, Stat, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fullName, todayISO } from "@/lib/format";
import { KIND_LABEL, band, fmt, readPath, type Followup, type Pathway, type Screening } from "@/lib/care-programs";
import { loadPrograms } from "@/lib/care-programs-store";
import { addMeasure, addProcedure, closeFollowup, recordProcedure, startFollowup } from "../actions";

export const dynamic = "force-dynamic";
const OK: Record<string, string> = {
  suivi: "Patient mis sous suivi.", mesure: "Mesure enregistrée.", clos: "Suivi clos.", inscrit: "Patient inscrit.", realise: "Intervention enregistrée.", resultat: "Résultat enregistré.", annule: "Inscription annulée.",
};
type Pt = { id: string; first_name: string; last_name: string; file_number: string; phone?: string | null };
const pc = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)} %` : "—");

export const metadata = { title: "Programme de soins" };

/** Programme de soins d'une spécialité : suivi chronique, parcours d'intervention ou dépistage. */
export default async function Page({ params, searchParams }: { params: Promise<{ code: string; key: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "medecin", "infirmier", "direction"]);
  const { code, key } = await params; const sp = await searchParams;
  const p = (await loadPrograms(await createClient())).all[key];
  if (!p || !p.active || !p.services.includes(code)) notFound();
  const editor = can(staff, ["admin", "medecin"]);
  const back = <><Link className="text-sm text-primary" href={`/services-cliniques/${code}`}>← Espace du service</Link>{editor && <Link className="ml-4 text-sm font-semibold text-primary" href={`/services-cliniques/${code}/programmes/parametrer?programme=${key}`}>Modifier ce programme</Link>}</>;
  return (
    <>
      <PageHeader title={p.title} subtitle={`${KIND_LABEL[p.kind]} · ${p.summary}`} actions={back} />
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      {p.kind === "suivi" ? await FollowupView(p, code, can(staff, ["admin", "medecin"]), can(staff, ["admin", "medecin", "infirmier"]))
        : p.kind === "parcours" ? await PathwayView(p, code, can(staff, ["admin", "medecin"]))
        : await ScreeningView(p, sp.vue === "tous")}
    </>
  );
}

async function FollowupView(p: Followup, code: string, doctor: boolean, nurse: boolean) {
  const supabase = await createClient();
  const { data: fus } = await supabase.from("care_followups").select("id, patient_id, targets, treatment, follow_months, created_at, patient:patients(id, first_name, last_name, file_number, phone)").eq("program", p.key).eq("active", true).order("created_at", { ascending: false }).limit(500);
  const ids = (fus ?? []).map((f) => f.id), pids = (fus ?? []).map((f) => f.patient_id);
  const forms = [...new Set(p.metrics.map((m) => m.source?.form).filter(Boolean))] as string[];
  const [{ data: meas }, { data: exams }] = await Promise.all([
    ids.length ? supabase.from("care_measures").select("followup_id, measured_on, values, created_at").in("followup_id", ids).order("measured_on", { ascending: false }) : Promise.resolve({ data: [] }),
    forms.length && pids.length ? supabase.from("specialty_exams").select("patient_id, form, created_at, data, results").in("form", forms).in("patient_id", pids).order("created_at", { ascending: false }) : Promise.resolve({ data: [] }),
  ]);
  type Pt2 = { date: string; ts: string; v: Record<string, number> };
  const rows = (fus ?? []).map((f) => {
    const pts: Pt2[] = (meas ?? []).filter((m) => m.followup_id === f.id).map((m) => ({ date: m.measured_on, ts: m.created_at.slice(0, 10) === m.measured_on ? m.created_at : `${m.measured_on}T12:00:00`, v: m.values as Record<string, number> }));
    for (const e of exams ?? []) {
      if (e.patient_id !== f.patient_id) continue;
      const v: Record<string, number> = {};
      for (const m of p.metrics) if (m.source && m.source.form === e.form) { const x = readPath(e, m.source.path); if (x != null) v[m.key] = x; }
      if (Object.keys(v).length) pts.push({ date: e.created_at.slice(0, 10), ts: e.created_at, v });
    }
    pts.sort((a, b) => b.ts.localeCompare(a.ts));
    const t = f.targets as Record<string, number>;
    const last = Object.fromEntries(p.metrics.map((m) => [m.key, pts.find((x) => x.v[m.key] != null)?.v[m.key] ?? null])) as Record<string, number | null>;
    const off = p.metrics.filter((m) => last[m.key] != null && t[m.key] != null && (m.goal === "max" ? last[m.key]! > t[m.key] : last[m.key]! < t[m.key]));
    const lastDate = pts[0]?.date ?? null;
    const due = new Date(+new Date(lastDate ?? f.created_at) + f.follow_months * 30.4 * 864e5);
    return { f, pts, t, last, off, lastDate, due, late: due < new Date() };
  }).sort((a, b) => b.off.length - a.off.length || Number(b.late) - Number(a.late));
  const ok = rows.filter((r) => r.pts.length && r.off.length === 0).length;
  return (
    <>
      <div className="mb-6 grid gap-4 sm:grid-cols-4" data-suivi-stats={`${rows.length}|${rows.filter((r) => r.off.length).length}`}>
        <Stat label="Patients suivis" value={rows.length} />
        <Stat label="À la cible" value={pc(ok, rows.length)} hint={`${ok} patient(s) à la dernière mesure`} />
        <Stat label="Hors cible" value={rows.filter((r) => r.off.length).length} />
        <Stat label="Visites en retard" value={rows.filter((r) => r.late).length} hint={`Rythme habituel : tous les ${p.months} mois`} />
      </div>
      <div className="flex flex-col gap-3">
        {rows.length === 0 && <Card><p className="text-sm text-muted">Aucun patient suivi dans ce programme.</p></Card>}
        {rows.map(({ f, pts, t, last, off, lastDate, due, late }) => { const pt = f.patient as unknown as Pt; return (
          <div key={f.id} className="rounded-[var(--radius-card)] border border-line bg-surface p-4 text-sm" data-suivi={off.length ? "hors_cible" : late ? "retard" : "ok"} data-dossier={pt.file_number}>
            <div className="flex flex-wrap items-center gap-2">
              <Link className="font-semibold text-primary" href={`/patients/${pt.id}`}>{fullName(pt)}</Link><span className="text-xs text-muted">{pt.file_number}{pt.phone ? ` · ${pt.phone}` : ""}</span>
              {off.length > 0 && <Badge tone="danger">Hors cible : {off.map((m) => m.label).join(", ")}</Badge>}
              {late ? <Badge tone="warn">Visite en retard depuis le {dateFr(due.toISOString())}</Badge> : <Badge>Prochaine visite vers le {dateFr(due.toISOString())}</Badge>}
            </div>
            <div className="mt-2 grid gap-x-6 gap-y-1 sm:grid-cols-3">
              {p.metrics.map((m) => (
                <p key={m.key}>{m.label} : <b className={off.includes(m) ? "text-danger" : ""}>{fmt(last[m.key])}</b> {m.unit} <span className="text-xs text-muted">(cible {m.goal === "max" ? "≤" : "≥"} {fmt(t[m.key])})</span></p>
              ))}
              {f.treatment && <p className="text-muted">Traitement : {f.treatment}</p>}
            </div>
            {pts.length > 1 && <p className="mt-1 text-xs text-muted">Évolution : {pts.slice(0, 6).reverse().map((x) => `${dateFr(x.date)} ${p.metrics.map((m) => fmt(x.v[m.key] ?? null)).join("/")}`).join(" → ")}</p>}
            {!lastDate && <p className="mt-1 text-xs text-muted">Aucune mesure encore.</p>}
            {nurse && (
              <details className="mt-2"><summary className="cursor-pointer text-xs font-semibold text-primary">Saisir une mesure{doctor ? " ou clore" : ""}</summary>
                <form action={addMeasure.bind(null, code, p.key, f.id)} className="mt-2 flex flex-wrap items-end gap-2" data-mesure-form>
                  <Field label="Date"><Input type="date" name="measured_on" defaultValue={todayISO()} /></Field>
                  {p.metrics.map((m) => <Field key={m.key} label={`${m.label}${m.unit ? ` (${m.unit})` : ""}`}><Input name={`m_${m.key}`} inputMode="decimal" className="w-28" /></Field>)}
                  <Field label="Observation"><Input name="note" /></Field>
                  <Submit variant="secondary">Enregistrer</Submit>
                </form>
                {doctor && <form action={closeFollowup.bind(null, code, p.key, f.id)} className="mt-2 flex items-end gap-2"><Field label="Motif de clôture"><Input name="reason" placeholder="Guérison, transfert, décès…" /></Field><Submit variant="ghost">Clore le suivi</Submit></form>}
              </details>
            )}
          </div>
        ); })}
      </div>
      {p.metrics.some((m) => m.source) && <p className="mt-2 text-xs text-muted">Les mesures saisies dans les examens de spécialité du dossier sont reprises automatiquement.</p>}
      {doctor && (
        <Card title="Mettre un patient sous suivi" className="mt-6">
          <form action={startFollowup.bind(null, code, p.key)} className="grid gap-3 sm:grid-cols-3" data-suivi-form>
            <Field label="N° de dossier *"><Input name="file_number" required placeholder="P26-00123" /></Field>
            {p.metrics.map((m) => <Field key={m.key} label={`Cible ${m.label} (${m.goal === "max" ? "au plus" : "au moins"}${m.unit ? `, ${m.unit}` : ""})`}><Input name={`t_${m.key}`} inputMode="decimal" /></Field>)}
            <Field label="Traitement"><Input name="treatment" placeholder={p.treatmentHint} /></Field>
            <Field label="Visite tous les (mois)"><Input name="follow_months" type="number" min={1} max={24} defaultValue={p.months} /></Field>
            <div className="self-end"><Submit>Mettre sous suivi</Submit></div>
          </form>
          <p className="mt-2 text-xs text-muted">Les cibles sont fixées par le médecin pour chaque patient, selon les recommandations qu&apos;il applique.</p>
        </Card>
      )}
    </>
  );
}

async function PathwayView(p: Pathway, code: string, doctor: boolean) {
  const supabase = await createClient();
  const { data } = await supabase.from("care_procedures").select("*, patient:patients(id, first_name, last_name, file_number), operator:profiles!care_procedures_operator_id_fkey(full_name)").eq("program", p.key).neq("status", "annule").order("created_at", { ascending: false }).limit(300);
  const cases = data ?? [];
  const done = cases.filter((c) => c.status === "resultat");
  const operated = cases.filter((c) => c.procedure_on);
  const comp = operated.filter((c) => (c.complications as string[]).length > 0).length;
  const tone = (c: { outcome_choice: string | null; outcome_value: number | null }) => p.outcome.choices ? p.outcome.choices.find((x) => x.value === c.outcome_choice) : band(p.outcome, c.outcome_value);
  const good = done.filter((c) => tone(c)?.tone === "ok").length;
  const sel = "rounded-lg border border-line px-2 py-1 text-sm";
  const outcomeField = p.outcome.choices
    ? <Field label={`${p.outcome.label} *`}><select name="outcome_choice" className={sel} defaultValue=""><option value="">—</option>{p.outcome.choices.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select></Field>
    : <Field label={`${p.outcome.label}${p.outcome.unit ? ` (${p.outcome.unit})` : ""} *`}><Input name="outcome_value" inputMode="decimal" className="w-24" /></Field>;
  const compBoxes = <fieldset className="w-full text-xs"><legend className="font-semibold">Complications</legend><div className="flex flex-wrap gap-3">{Object.entries(p.complications).map(([k, v]) => <label key={k} className="flex items-center gap-1"><input type="checkbox" name="complications" value={k} />{v}</label>)}</div></fieldset>;
  return (
    <>
      <div className="mb-6 grid gap-4 sm:grid-cols-4" data-parcours-stats={`${done.length}|${good}|${comp}`}>
        <Stat label="En attente" value={cases.filter((c) => c.status === "en_attente").length} />
        <Stat label="Interventions" value={operated.length} hint={`${cases.filter((c) => c.status === "realise").length} sans résultat encore`} />
        <Stat label="Bon résultat" value={pc(good, done.length)} hint={`${p.outcome.label} · ${done.length} résultat(s)`} />
        <Stat label="Complications" value={pc(comp, operated.length)} hint={`${comp} intervention(s) concernée(s)`} />
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="flex flex-col gap-3 lg:col-span-2">
          {cases.length === 0 && <Card><p className="text-sm text-muted">Aucun patient inscrit.</p></Card>}
          {cases.map((c) => { const pt = c.patient as unknown as Pt; const t = tone(c); return (
            <div key={c.id} className="rounded-[var(--radius-card)] border border-line bg-surface p-4 text-sm" data-parcours={c.status} data-dossier={pt.file_number}>
              <div className="flex flex-wrap items-center gap-2">
                <Link className="font-semibold text-primary" href={`/patients/${pt.id}`}>{fullName(pt)}</Link><span className="text-xs text-muted">{pt.file_number}</span>
                {c.side && p.sides && <Badge>{p.sides[c.side]}</Badge>}
                <Badge tone={c.status === "resultat" ? "ok" : c.status === "realise" ? "warn" : "neutral"}>{{ en_attente: "En attente", realise: "Fait, résultat à recueillir", resultat: "Résultat connu", annule: "Annulé" }[c.status as string]}</Badge>
                {t && <Badge tone={t.tone}>{t.label}</Badge>}
              </div>
              <p className="mt-1">{c.technique ? p.techniques[c.technique] : p.procedure}{c.pre_value != null && p.pre ? ` · ${p.pre.label} : ${fmt(c.pre_value)}` : ""}{c.procedure_on ? ` · le ${dateFr(c.procedure_on)}` : ""}{c.operator ? ` · ${(c.operator as { full_name: string }).full_name}` : ""}</p>
              {(c.complications as string[]).length > 0 && <p className="text-danger">Complications : {(c.complications as string[]).map((x) => p.complications[x] ?? x).join(", ")}</p>}
              {c.status === "resultat" && !p.outcome.choices && <p>{p.outcome.label} : {fmt(c.outcome_value)} {p.outcome.unit ?? ""} ({dateFr(c.outcome_on)})</p>}
              {doctor && c.status === "en_attente" && (
                <details className="mt-2"><summary className="cursor-pointer text-xs font-semibold text-primary">Enregistrer l&apos;intervention</summary>
                  <form action={recordProcedure.bind(null, code, p.key, c.id)} className="mt-2 flex flex-wrap items-end gap-2" data-intervention-form>
                    <input type="hidden" name="step" value="intervention" />
                    <Field label="Date"><Input type="date" name="procedure_on" defaultValue={todayISO()} required /></Field>
                    <Field label="Technique"><select name="technique" className={sel} defaultValue={c.technique ?? ""}><option value="">—</option>{Object.entries(p.techniques).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
                    {compBoxes}
                    <Submit variant="secondary">Enregistrer</Submit>
                  </form>
                  <form action={recordProcedure.bind(null, code, p.key, c.id)} className="mt-2"><input type="hidden" name="step" value="annuler" /><Submit variant="ghost" pendingText="…">Annuler l&apos;inscription</Submit></form>
                </details>
              )}
              {doctor && c.status === "realise" && (
                <form action={recordProcedure.bind(null, code, p.key, c.id)} className="mt-2 flex flex-wrap items-end gap-2" data-resultat-form>
                  <input type="hidden" name="step" value="resultat" />
                  <Field label="Date du résultat"><Input type="date" name="outcome_on" defaultValue={todayISO()} required /></Field>
                  {outcomeField}
                  <details className="w-full text-xs"><summary className="cursor-pointer">Complications survenues depuis</summary>{compBoxes}</details>
                  <Submit variant="secondary">Enregistrer le résultat</Submit>
                  <span className="w-full text-xs text-muted">Résultat attendu {p.outcome.delayDays ? `vers le ${dateFr(new Date(+new Date(c.procedure_on) + p.outcome.delayDays * 864e5).toISOString())}` : "après l'intervention"}.</span>
                </form>
              )}
            </div>
          ); })}
        </div>
        {doctor && (
          <Card title="Inscrire un patient">
            <form action={addProcedure.bind(null, code, p.key)} className="flex flex-col gap-2" data-inscription-form>
              <Field label="N° de dossier *"><Input name="file_number" required /></Field>
              {p.sides && <Field label="Côté *"><Select name="side">{Object.entries(p.sides).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>}
              <Field label="Technique prévue"><Select name="technique" defaultValue=""><option value="">—</option>{Object.entries(p.techniques).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
              {p.pre && <Field label={`${p.pre.label}${p.pre.unit ? ` (${p.pre.unit})` : ""}`}><Input name="pre_value" inputMode="decimal" /></Field>}
              <Field label="Remarques"><Input name="notes" /></Field>
              <Submit>Inscrire</Submit>
            </form>
            {p.outcome.bands && <ul className="mt-3 text-xs text-muted">{p.outcome.bands.map((b) => <li key={b.label}>{b.label}</li>)}</ul>}
          </Card>
        )}
      </div>
    </>
  );
}

async function ScreeningView(p: Screening, all: boolean) {
  const supabase = await createClient();
  const forms = p.evidence.forms ?? [];
  const { data, error } = await supabase.rpc("care_screening", {
    p_icd: p.population.icd ?? [], p_min_age: p.population.minAge ?? null, p_max_age: p.population.maxAge ?? null, p_max_age_months: p.population.maxAgeMonths ?? null, p_sex: p.population.sex ?? null,
    p_forms: forms.map((f) => f.form), p_form_fields: forms.map((f) => f.field ?? ""), p_lab: p.evidence.lab ?? [], p_imaging: p.evidence.imaging ?? [],
  });
  const limit = p.months == null ? null : new Date(Date.now() - p.months * 30.4 * 864e5).toISOString().slice(0, 10);
  const rows = ((data ?? []) as (Pt & { patient_id: string; birth_date: string | null; last_done: string | null })[])
    .map((r) => ({ ...r, due: !r.last_done || (limit != null && r.last_done < limit) }))
    .sort((a, b) => Number(b.due) - Number(a.due) || fullName(a).localeCompare(fullName(b)));
  const ok = rows.filter((r) => !r.due).length;
  // toute la population : les derniers examens d'abord ; sinon les patients à convoquer
  const shown = all ? [...rows].sort((a, b) => (b.last_done ?? "").localeCompare(a.last_done ?? "") || fullName(a).localeCompare(fullName(b))) : rows.filter((r) => r.due);
  return (
    <>
      {error && <Notice tone="danger">{error.message}</Notice>}
      <div className="mb-6 grid gap-4 sm:grid-cols-3" data-depistage={`${rows.length}|${ok}`}>
        <Stat label="Population concernée" value={rows.length} hint={p.population.label} />
        <Stat label="À jour" value={pc(ok, rows.length)} hint={`${p.evidence.label}${p.months ? ` dans les ${p.months} derniers mois` : ", au moins une fois"}`} />
        <Stat label="À convoquer" value={rows.length - ok} />
      </div>
      <div className="mb-3 flex gap-3 text-sm"><Link className={all ? "text-primary" : "font-semibold"} href="?">À convoquer</Link><Link className={all ? "font-semibold" : "text-primary"} href="?vue=tous">Toute la population</Link></div>
      <Table head={["Patient", "Téléphone", "Âge", "Dernier examen", ""]} empty={all ? "Aucun patient dans la population." : "Personne à convoquer."}>
        {shown.slice(0, 300).map((r) => (
          <tr key={r.patient_id} data-depiste={r.due ? "a_faire" : "a_jour"} data-dossier={r.file_number}>
            <Td><Link className="font-semibold text-primary" href={`/patients/${r.patient_id}`}>{fullName(r)}</Link> <span className="text-xs text-muted">{r.file_number}</span></Td>
            <Td>{r.phone ?? "—"}</Td><Td>{r.birth_date ? `${Math.floor((Date.now() - +new Date(r.birth_date)) / (365.25 * 864e5))} ans` : "—"}</Td>
            <Td>{r.last_done ? dateFr(r.last_done) : "Jamais"}</Td>
            <Td>{r.due ? <Badge tone="warn">À programmer</Badge> : <Badge tone="ok">À jour</Badge>}</Td>
          </tr>
        ))}
      </Table>
      {shown.length > 300 && <p className="mt-2 text-xs text-muted">300 premiers patients affichés sur {shown.length}.</p>}
      <p className="mt-2 text-xs text-muted">Population : {p.population.label}. Examen attendu : {p.evidence.label}. Pour convoquer un patient, donnez-lui un rendez-vous depuis son dossier.</p>
    </>
  );
}
