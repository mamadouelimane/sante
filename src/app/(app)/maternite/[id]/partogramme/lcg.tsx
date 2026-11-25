import { Badge, Card, Field, Input, Notice, Select } from "@/components/ui";
import { Submit } from "@/components/submit";
import { dateTimeFr } from "@/lib/format";
import { DECEL, LCG_LIMIT_H, LCG_LIQUOR, POSITION, lcgActive, lcgAssess, secondStage, type LcgObs } from "@/lib/maternity-safety";
import { addLcgObs } from "../../safety-actions";
import { closeLabour } from "./actions";

type O = LcgObs & { id: string; drugs: string | null; note: string | null; who: { full_name: string } | null };
type Rec = { id: string; started_at: string; membranes_ruptured_at: string | null; status: string; closed_at: string | null; closing_note: string | null; companion_name: string | null };
const ISSUE: Record<string, string> = { en_cours: "En cours", accouchee: "Accouchement par voie basse", cesarienne: "Césarienne", transferee: "Transférée", interrompu: "Interrompu" };
const H = 3600e3;
const local = (d = new Date()) => d.toISOString().slice(0, 16);
const hhmm = (s: string) => new Date(s).toISOString().slice(11, 16);
const yn = (v: boolean | null) => (v === null ? "" : v ? "O" : "N");

/** Une ligne du guide : une cellule par observation, en rouge si la valeur franchit le seuil OMS. */
function Row({ label, obs, flags, k, render, threshold }: { label: string; obs: O[]; flags: Map<string, Set<string>>; k: string; render: (o: O) => string | number | null; threshold?: string }) {
  return (
    <tr className="border-t border-line">
      <th className="sticky left-0 whitespace-nowrap bg-surface px-2 py-1 text-left text-xs font-medium">{label}{threshold && <div className="text-[10px] font-normal text-muted">alerte : {threshold}</div>}</th>
      {obs.map((o) => { const v = render(o); const bad = flags.get(o.id)?.has(k); return <td key={o.id} data-cell={k} className={`px-2 py-1 text-center text-xs tabular-nums ${bad ? "bg-danger-soft font-semibold text-danger" : ""}`}>{v === null || v === "" ? "" : v}</td>; })}
    </tr>
  );
}
function Section({ title, span }: { title: string; span: number }) {
  return <tr><td colSpan={span + 1} className="bg-bg px-2 py-1 text-xs font-semibold uppercase tracking-wide text-muted">{title}</td></tr>;
}

/** Courbe de dilatation en phase active (≥ 5 cm), avec le temps passé à chaque centimètre comparé à la limite OMS. */
function Dilation({ obs }: { obs: O[] }) {
  const t0 = lcgActive(obs);
  const pts = obs.filter((o) => o.cervix_cm !== null && Number(o.cervix_cm) >= 5);
  if (!t0 || pts.length === 0) return <p className="text-sm text-muted">La courbe commence à 5 cm (phase active).</p>;
  const W = 640, Hh = 200, L = 36, T = 10, PW = W - L - 10, PH = Hh - T - 30;
  const span = Math.max(8, Math.ceil((Math.max(Date.now(), ...pts.map((o) => +new Date(o.observed_at))) - t0) / H) + 1);
  const x = (t: number) => L + ((t - t0) / (span * H)) * PW, y = (c: number) => T + PH - ((c - 5) / 5) * PH;
  return (
    <svg viewBox={`0 0 ${W} ${Hh}`} className="w-full" role="img" aria-label="Dilatation en phase active" data-lcg-courbe>
      {[5, 6, 7, 8, 9, 10].map((c) => <g key={c}><line x1={L} x2={L + PW} y1={y(c)} y2={y(c)} stroke="#e5e7eb" /><text x={L - 6} y={y(c) + 4} fontSize="10" textAnchor="end" fill="#6b7280">{c}</text>
        {LCG_LIMIT_H[c] && <text x={L + PW} y={y(c) - 3} fontSize="9" textAnchor="end" fill="#9ca3af">limite {String(LCG_LIMIT_H[c]).replace(".", ",")} h</text>}</g>)}
      {Array.from({ length: span + 1 }, (_, h) => <text key={h} x={x(t0 + h * H)} y={Hh - 12} fontSize="10" textAnchor="middle" fill="#6b7280">{h}</text>)}
      <text x={L + PW} y={Hh - 1} fontSize="10" textAnchor="end" fill="#6b7280">heures depuis 5 cm</text>
      <polyline fill="none" stroke="#1d4ed8" strokeWidth="1.5" points={pts.map((o) => `${x(+new Date(o.observed_at))},${y(Number(o.cervix_cm))}`).join(" ")} />
      {pts.map((o) => { const cx = x(+new Date(o.observed_at)), cy = y(Number(o.cervix_cm)); return <g key={o.id} stroke="#1d4ed8" strokeWidth="2"><line x1={cx - 5} y1={cy - 5} x2={cx + 5} y2={cy + 5} /><line x1={cx - 5} y1={cy + 5} x2={cx + 5} y2={cy - 5} /></g>; })}
    </svg>
  );
}

export function LcgView({ pregnancyId, rec, obs, para, write }: { pregnancyId: string; rec: Rec; obs: O[]; para: number; write: boolean }) {
  const live = rec.status === "en_cours";
  const { alerts, due, flags } = lcgAssess(obs, para, rec.membranes_ruptured_at);
  const t0 = lcgActive(obs), s2 = secondStage(obs);
  const n = obs.length;
  const c = [...obs].reverse().find((o) => o.cervix_cm !== null);
  const plans = obs.filter((o) => o.assessment || o.plan);
  return (
    <div className="flex flex-col gap-6" data-lcg>
      <div className="flex flex-wrap gap-2 text-sm">
        <Badge tone={live ? "primary" : "neutral"}>{ISSUE[rec.status]}</Badge>
        <Badge tone="info">Guide de soins du travail OMS 2020</Badge>
        {c && <Badge>Dernière dilatation : {String(c.cervix_cm).replace(".", ",")} cm</Badge>}
        {s2 ? <Badge tone="warn">Deuxième phase depuis {dateTimeFr(new Date(s2).toISOString())}</Badge> : t0 ? <Badge>Phase active depuis {dateTimeFr(new Date(t0).toISOString())}</Badge> : <Badge tone="neutral">Phase de latence (moins de 5 cm)</Badge>}
        {rec.companion_name && <Badge>Accompagnant : {rec.companion_name}</Badge>}
        {rec.membranes_ruptured_at && <Badge>Membranes rompues le {dateTimeFr(rec.membranes_ruptured_at)}</Badge>}
      </div>
      {live && alerts.length > 0 && <div className="flex flex-col gap-2" data-alertes>{alerts.map((a, i) => <Notice key={i} tone={a.level === "danger" ? "danger" : "warn"}>{a.text}</Notice>)}</div>}
      {live && alerts.length > 0 && <p className="-mt-4 text-xs text-muted">Chaque alerte appelle une évaluation et un plan notés ci-dessous (décision partagée avec la femme).</p>}
      {live && due.length > 0 && <Notice tone="info"><b>Évaluations attendues</b><ul className="mt-1 list-disc pl-5" data-dues>{due.map((d) => <li key={d}>{d}</li>)}</ul></Notice>}
      <Card title="Guide de soins du travail">
        {n === 0 ? <p className="text-sm text-muted">Aucune observation.</p> : (
          <div className="overflow-x-auto">
            <table className="min-w-full border-collapse" data-lcg-grille>
              <thead><tr><th className="sticky left-0 bg-surface px-2 py-1 text-left text-xs">Heure</th>{obs.map((o) => <th key={o.id} className="px-2 py-1 text-xs tabular-nums">{hhmm(o.observed_at)}</th>)}</tr></thead>
              <tbody>
                <Section title="Soins de soutien" span={n} />
                <Row label="Accompagnant" k="companion" obs={obs} flags={flags} render={(o) => yn(o.companion)} threshold="N" />
                <Row label="Soulagement de la douleur" k="pain_relief" obs={obs} flags={flags} render={(o) => yn(o.pain_relief)} threshold="N" />
                <Row label="Apport oral" k="oral_fluid" obs={obs} flags={flags} render={(o) => yn(o.oral_fluid)} threshold="N" />
                <Row label="Position" k="posture" obs={obs} flags={flags} render={(o) => (o.posture === "couchee" ? "DD" : o.posture === "mobile" ? "MO" : "")} threshold="couchée sur le dos" />
                <Section title="Bébé" span={n} />
                <Row label="RCF de base (bpm)" k="fhr" obs={obs} flags={flags} render={(o) => o.fhr} threshold="< 110 ou ≥ 160" />
                <Row label="Décélérations" k="fhr_decel" obs={obs} flags={flags} render={(o) => o.fhr_decel} threshold="L (tardives)" />
                <Row label="Liquide amniotique" k="liquor" obs={obs} flags={flags} render={(o) => (o.liquor ? `${o.liquor}${o.liquor === "M" && o.meconium ? "+".repeat(o.meconium) : ""}` : null)} threshold="M+++ ou B" />
                <Row label="Position fœtale" k="fetal_position" obs={obs} flags={flags} render={(o) => o.fetal_position} threshold="OP ou OT" />
                <Row label="Bosse sérosanguine" k="caput" obs={obs} flags={flags} render={(o) => (o.caput ? "+".repeat(o.caput) : o.caput === 0 ? "0" : null)} threshold="+++" />
                <Row label="Modelage" k="moulding" obs={obs} flags={flags} render={(o) => (o.moulding ? "+".repeat(o.moulding) : o.moulding === 0 ? "0" : null)} threshold="+++" />
                <Section title="Femme" span={n} />
                <Row label="Pouls" k="maternal_pulse" obs={obs} flags={flags} render={(o) => o.maternal_pulse} threshold="< 60 ou ≥ 120" />
                <Row label="Tension" k="bp" obs={obs} flags={flags} render={(o) => (o.bp_sys ? `${o.bp_sys}/${o.bp_dia}` : null)} threshold="sys < 80 ou ≥ 140, dia ≥ 90" />
                <Row label="Température (°C)" k="temp" obs={obs} flags={flags} render={(o) => (o.temp !== null ? String(o.temp).replace(".", ",") : null)} threshold="< 35 ou ≥ 37,5" />
                <Row label="Urines" k="urine" obs={obs} flags={flags} render={(o) => [o.urine_protein && `P${o.urine_protein === "neg" ? "-" : o.urine_protein}`, o.urine_acetone && `A${o.urine_acetone === "neg" ? "-" : o.urine_acetone}`].filter(Boolean).join(" ")} threshold="P++ ou A++" />
                <Section title="Progression du travail" span={n} />
                <Row label="Contractions / 10 min" k="contractions" obs={obs} flags={flags} render={(o) => (o.contractions_10min !== null ? `${o.contractions_10min}${o.contraction_secs ? ` × ${o.contraction_secs} s` : ""}` : null)} threshold="≤ 2 ou > 5 ; < 20 ou > 60 s" />
                <Row label="Dilatation (cm)" k="cervix" obs={obs} flags={flags} render={(o) => (o.cervix_cm !== null ? String(o.cervix_cm).replace(".", ",") : null)} />
                <Row label="Descente (/5)" k="descent" obs={obs} flags={flags} render={(o) => o.descent_fifths} />
                <Section title="Médicaments" span={n} />
                <Row label="Ocytocine (gouttes/min)" k="oxy" obs={obs} flags={flags} render={(o) => o.oxytocin_drops} />
                <Row label="Médicaments, perfusions" k="drugs" obs={obs} flags={flags} render={(o) => o.drugs} />
              </tbody>
            </table>
          </div>)}
        <p className="mt-2 text-xs text-muted">O : oui, N : non ; DD : décubitus dorsal, MO : mobile. Une case rouge franchit le seuil d&apos;alerte du guide OMS.</p>
      </Card>
      <Card title="Dilatation en phase active"><Dilation obs={obs} /></Card>
      {plans.length > 0 && (
        <Card title="Évaluations et plans (décision partagée)">
          <ul className="space-y-2 text-sm" data-plans>{plans.map((o) => <li key={o.id}><span className="text-muted">{dateTimeFr(o.observed_at)} · {o.who?.full_name}</span>{o.assessment && <div><b>Évaluation :</b> {o.assessment}</div>}{o.plan && <div><b>Plan :</b> {o.plan}</div>}</li>)}</ul>
        </Card>)}
      {live && write && (
        <Card title="Nouvelle évaluation">
          <form action={addLcgObs.bind(null, pregnancyId, rec.id)} className="grid gap-3 sm:grid-cols-6" data-lcg-form>
            <Field label="Heure" className="sm:col-span-2"><Input type="datetime-local" name="observed_at" defaultValue={local()} /></Field>
            {([["companion", "Accompagnant"], ["pain_relief", "Soulagement douleur"], ["oral_fluid", "Apport oral"]] as const).map(([k, l]) =>
              <Field key={k} label={l}><Select name={k} defaultValue=""><option value="">—</option><option value="1">Oui</option><option value="0">Non</option></Select></Field>)}
            <Field label="Position"><Select name="posture" defaultValue=""><option value="">—</option><option value="mobile">Mobile, au choix</option><option value="couchee">Couchée sur le dos</option></Select></Field>
            <Field label="RCF (bpm)"><Input name="fhr" inputMode="numeric" /></Field>
            <Field label="Décélérations"><Select name="fhr_decel" defaultValue=""><option value="">—</option>{Object.entries(DECEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
            <Field label="Liquide"><Select name="liquor" defaultValue=""><option value="">—</option>{Object.entries(LCG_LIQUOR).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
            <Field label="Méconium"><Select name="meconium" defaultValue=""><option value="">—</option><option value="1">+ (fluide)</option><option value="2">++</option><option value="3">+++ (épais)</option></Select></Field>
            <Field label="Position fœtale"><Select name="fetal_position" defaultValue=""><option value="">—</option>{Object.entries(POSITION).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
            <Field label="Bosse / modelage"><div className="flex gap-1"><Select name="caput" defaultValue="" aria-label="Bosse"><option value="">—</option>{[0, 1, 2, 3].map((m) => <option key={m} value={m}>{m ? "+".repeat(m) : "0"}</option>)}</Select><Select name="moulding" defaultValue="" aria-label="Modelage"><option value="">—</option>{[0, 1, 2, 3].map((m) => <option key={m} value={m}>{m ? "+".repeat(m) : "0"}</option>)}</Select></div></Field>
            <Field label="Pouls"><Input name="pulse" inputMode="numeric" /></Field>
            <Field label="TA systolique"><Input name="sys" inputMode="numeric" /></Field>
            <Field label="TA diastolique"><Input name="dia" inputMode="numeric" /></Field>
            <Field label="Température"><Input name="temp" inputMode="decimal" /></Field>
            <Field label="Protéinurie"><Select name="prot" defaultValue=""><option value="">—</option>{["neg", "traces", "+", "++", "+++"].map((v) => <option key={v} value={v}>{v === "neg" ? "négative" : v}</option>)}</Select></Field>
            <Field label="Acétonurie"><Select name="acet" defaultValue=""><option value="">—</option>{["neg", "traces", "+", "++", "+++"].map((v) => <option key={v} value={v}>{v === "neg" ? "négative" : v}</option>)}</Select></Field>
            <Field label="Contractions / 10 min"><Input name="contr" inputMode="numeric" /></Field>
            <Field label="Durée (s)"><Input name="contr_secs" inputMode="numeric" /></Field>
            <Field label="Dilatation (cm)"><Input name="cervix" inputMode="decimal" /></Field>
            <Field label="Descente (/5)"><Select name="descent" defaultValue=""><option value="">—</option>{[5, 4, 3, 2, 1, 0].map((d) => <option key={d} value={d}>{d}/5</option>)}</Select></Field>
            <Field label="Ocytocine (gouttes/min)"><Input name="oxy" inputMode="numeric" /></Field>
            <Field label="Médicaments, perfusions" className="sm:col-span-3"><Input name="drugs" /></Field>
            <Field label="Évaluation" className="sm:col-span-3"><Input name="assessment" placeholder="Obligatoire si une valeur est en alerte" /></Field>
            <Field label="Plan décidé avec la femme" className="sm:col-span-3"><Input name="plan" /></Field>
            <div className="sm:col-span-6"><Submit>Enregistrer l&apos;évaluation</Submit></div>
          </form>
        </Card>)}
      {live && write && (
        <Card title="Clore le suivi du travail">
          <form action={closeLabour.bind(null, pregnancyId, rec.id)} className="flex flex-wrap items-end gap-3" data-clore>
            <Field label="Issue"><Select name="status" defaultValue="accouchee">{Object.entries(ISSUE).filter(([k]) => k !== "en_cours").map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
            <Field label="Remarque (obligatoire si transfert ou interruption)" className="min-w-72 flex-1"><Input name="note" /></Field>
            <Submit variant="secondary">Clore</Submit>
          </form>
        </Card>)}
      {!live && rec.closing_note && <p className="text-sm text-muted">Clos le {dateTimeFr(rec.closed_at!)} : {rec.closing_note}</p>}
    </div>
  );
}
