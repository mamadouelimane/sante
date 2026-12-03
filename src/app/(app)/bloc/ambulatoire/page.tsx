import Link from "next/link";
import { Badge, Card, Field, Input, Notice, PageHeader, Select } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr, fullName } from "@/lib/format";
import { addDayCase, dischargeHome, postCall, preCall } from "./actions";

export const dynamic = "force-dynamic";
type Case = { surgery_id: string; pre_call_at: string | null; pre_call_reached: boolean | null; pre_call_checks: string[]; discharged_home_at: string | null; chung_total: number | null;
  escort_name: string | null; post_call_at: string | null; post_call_reached: boolean | null; post_issues: string[]; post_action: string | null; post_pain: number | null;
  surgery: { id: string; procedure: string; scheduled_at: string; status: string; out_room_at: string | null; pacu_in_at: string | null; pacu_out_at: string | null;
    patient: { first_name: string; last_name: string; file_number: string; phone: string | null } | null } | null };
const PRE = [["jeune", "Jeûne compris (heure limite)"], ["accompagnant", "Accompagnant adulte pour le retour et la nuit"], ["consignes", "Consignes (douche, bijoux, vernis)"], ["traitement", "Traitement habituel : poursuivi ou arrêté selon la consigne"]] as const;
const CHUNG = [["vitals", "Constantes", ["Écart > 40 % du préopératoire", "Écart 20 à 40 %", "Écart < 20 %"]], ["activity", "Marche et orientation", ["Ni marche ni orientation", "Marche ou orientation", "Marche assurée, orienté"]],
  ["nausea", "Nausées, vomissements", ["Importants", "Modérés", "Minimes"]], ["pain", "Douleur", ["Non contrôlée", "Contrôlée par antalgique injectable", "Contrôlée par antalgique oral"]],
  ["bleeding", "Saignement chirurgical", ["Important", "Modéré", "Minime"]]] as const;
const ISSUES = [["douleur", "Douleur mal soulagée"], ["saignement", "Saignement"], ["fievre", "Fièvre"], ["nausees", "Nausées, vomissements"], ["urines", "Difficulté à uriner"], ["autre", "Autre"]] as const;
const ACTION: Record<string, string> = { aucune: "Aucune", conseil: "Conseil téléphonique", consultation: "Consultation programmée", retour_urgences: "Retour aux urgences", hospitalisation: "Hospitalisation" };

/**
 * Chirurgie ambulatoire : appel de la veille, sortie à domicile selon le score de Chung (au moins 9/10, aucun critère à 0,
 * accompagnant obligatoire — vérifié en base), appel du lendemain avec le suivi des complications.
 */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const since = new Date(Date.now() - 14 * 86_400_000).toISOString(), soon = new Date(Date.now() + 7 * 86_400_000).toISOString();
  const [{ data: raw }, { data: upcoming }] = await Promise.all([
    supabase.from("day_surgery_cases").select("surgery_id, pre_call_at, pre_call_reached, pre_call_checks, discharged_home_at, chung_total, escort_name, post_call_at, post_call_reached, post_issues, post_action, post_pain, surgery:surgeries(id, procedure, scheduled_at, status, out_room_at, pacu_in_at, pacu_out_at, patient:patients(first_name, last_name, file_number, phone))")
      .gte("created_at", since).order("created_at"),
    supabase.from("surgeries").select("id, procedure, scheduled_at, patient:patients(first_name, last_name)").eq("status", "programmee").gte("scheduled_at", new Date().toISOString()).lte("scheduled_at", soon).order("scheduled_at").limit(100),
  ]);
  const cases = ((raw ?? []) as unknown as Case[]).filter((c) => c.surgery && c.surgery.status !== "annulee");
  const inCase = new Set(cases.map((c) => c.surgery_id));
  const toCallBefore = cases.filter((c) => !c.pre_call_at && !c.surgery!.out_room_at);
  const toDischarge = cases.filter((c) => c.surgery!.out_room_at && !c.discharged_home_at);
  const toCallAfter = cases.filter((c) => c.discharged_home_at && !c.post_call_at);
  const followed = cases.filter((c) => c.post_call_at);
  const complications = followed.filter((c) => c.post_issues.length > 0);
  const name = (c: Case) => c.surgery?.patient ? fullName(c.surgery.patient) : "Patient";
  const head = (c: Case) => <p className="text-sm"><b>{name(c)}</b> · {c.surgery!.procedure} · {dateTimeFr(c.surgery!.scheduled_at)}{c.surgery!.patient?.phone ? <> · <a href={`tel:${c.surgery!.patient.phone}`} className="text-primary">{c.surgery!.patient.phone}</a></> : null}</p>;
  return (
    <>
      <PageHeader title="Chirurgie ambulatoire" subtitle={`${toCallBefore.length} appel(s) de la veille · ${toDischarge.length} sortie(s) à préparer · ${toCallAfter.length} appel(s) du lendemain · ${followed.length ? `${complications.length}/${followed.length} complication(s) signalée(s) en 14 jours` : "aucun suivi encore"}`}
        actions={<Link className="text-sm text-primary" href="/bloc/sspi">Salle de réveil</Link>} />
      {sp.ok && <Notice tone="ok">{({ ajoutee: "Intervention inscrite en ambulatoire.", appel_veille: "Appel de la veille enregistré.", sortie: "Sortie à domicile enregistrée.", appel_lendemain: "Appel du lendemain enregistré." } as Record<string, string>)[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}

      <Card title="Inscrire une intervention programmée en ambulatoire">
        <form action={addDayCase} className="flex flex-wrap items-end gap-3" data-add-case>
          <Field label="Intervention (7 prochains jours)"><Select name="surgery_id" required defaultValue=""><option value="" disabled>Choisir…</option>
            {((upcoming ?? []) as unknown as { id: string; procedure: string; scheduled_at: string; patient: { first_name: string; last_name: string } | null }[]).filter((s) => !inCase.has(s.id))
              .map((s) => <option key={s.id} value={s.id}>{dateTimeFr(s.scheduled_at)} · {s.patient ? fullName(s.patient) : ""} · {s.procedure}</option>)}</Select></Field>
          <Submit variant="secondary">Inscrire</Submit>
        </form>
        <p className="mt-1 text-xs text-muted">Un patient orienté vers l&apos;ambulatoire à la sortie de la salle de réveil est inscrit automatiquement.</p>
      </Card>

      <Card title={`Appels de la veille · ${toCallBefore.length}`}>
        {!toCallBefore.length ? <p className="text-sm text-muted">Aucun appel à passer.</p> : toCallBefore.map((c) => (
          <form key={c.surgery_id} id={`a-${c.surgery_id}`} action={preCall.bind(null, c.surgery_id)} className="border-b border-line py-3 last:border-0" data-pre-call={c.surgery_id}>
            {head(c)}
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">{PRE.map(([k, l]) => <label key={k} className="flex items-center gap-2"><input type="checkbox" name="check" value={k} />{l}</label>)}</div>
            <div className="mt-2 flex flex-wrap items-end gap-3">
              <Field label="Joint ?"><Select name="reached" defaultValue="1"><option value="1">Oui</option><option value="0">Non joint</option></Select></Field>
              <Field label="Remarque"><Input name="notes" /></Field><Submit variant="secondary">Enregistrer l&apos;appel</Submit>
            </div>
          </form>))}
      </Card>

      <Card title={`Sorties à domicile · ${toDischarge.length}`}>
        {!toDischarge.length ? <p className="text-sm text-muted">Aucun patient à faire sortir.</p> : toDischarge.map((c) => (
          <form key={c.surgery_id} id={`a-${c.surgery_id}`} action={dischargeHome.bind(null, c.surgery_id)} className="border-b border-line py-3 last:border-0" data-discharge={c.surgery_id}>
            {head(c)}
            {c.surgery!.pacu_in_at && !c.surgery!.pacu_out_at && <p className="text-sm text-warn">Encore en salle de réveil : la sortie à domicile suit la sortie de SSPI.</p>}
            {c.pre_call_at && !c.pre_call_checks.includes("accompagnant") && <p className="text-sm text-warn">Accompagnant non confirmé lors de l&apos;appel de la veille.</p>}
            <div className="mt-2 grid gap-3 md:grid-cols-5">{CHUNG.map(([k, l, opts]) => (
              <Field key={k} label={l}><Select name={k} required defaultValue=""><option value="" disabled>Choisir…</option>{opts.map((o, i) => <option key={i} value={i}>{i} — {o}</option>)}</Select></Field>))}</div>
            <div className="mt-2 flex flex-wrap items-end gap-3">
              <Field label="Accompagnant (nom)"><Input name="escort" required minLength={3} /></Field>
              <Field label="Téléphone de l'accompagnant"><Input name="escort_phone" type="tel" /></Field>
              <Submit>Sortie à domicile</Submit>
            </div>
            <p className="mt-1 text-xs text-muted">Score de Chung (PADSS) : au moins 9/10 sans critère à 0. Remettez les consignes écrites et le numéro à appeler.</p>
          </form>))}
      </Card>

      <Card title={`Appels du lendemain · ${toCallAfter.length}`}>
        {!toCallAfter.length ? <p className="text-sm text-muted">Aucun appel à passer.</p> : toCallAfter.map((c) => (
          <form key={c.surgery_id} id={`a-${c.surgery_id}`} action={postCall.bind(null, c.surgery_id)} className="border-b border-line py-3 last:border-0" data-post-call={c.surgery_id}>
            {head(c)}<p className="text-xs text-muted">Sorti le {dateTimeFr(c.discharged_home_at!)} (Chung {c.chung_total}/10{c.escort_name ? `, avec ${c.escort_name}` : ""})</p>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">{ISSUES.map(([k, l]) => <label key={k} className="flex items-center gap-2"><input type="checkbox" name="issue" value={k} />{l}</label>)}</div>
            <div className="mt-2 flex flex-wrap items-end gap-3">
              <Field label="Joint ?"><Select name="reached" defaultValue="1"><option value="1">Oui</option><option value="0">Non joint</option></Select></Field>
              <Field label="Douleur (EVA)"><Input type="number" name="pain" min={0} max={10} className="w-20" /></Field>
              <Field label="Suite donnée"><Select name="action" defaultValue="aucune">{Object.entries(ACTION).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
              <Field label="Remarque"><Input name="notes" /></Field><Submit variant="secondary">Enregistrer l&apos;appel</Submit>
            </div>
          </form>))}
      </Card>

      {followed.length > 0 && (
        <Card title="Suivis des 14 derniers jours">
          <ul className="divide-y divide-line text-sm" data-followed>{followed.map((c) => (
            <li key={c.surgery_id} className="flex flex-wrap items-center gap-2 py-2"><b>{name(c)}</b> · {c.surgery!.procedure}
              {!c.post_call_reached ? <Badge tone="warn">non joint</Badge> : c.post_issues.length ? <Badge tone="danger">{c.post_issues.map((i) => ISSUES.find(([k]) => k === i)?.[1] ?? i).join(", ")}</Badge> : <Badge tone="ok">sans problème</Badge>}
              {c.post_action && c.post_action !== "aucune" && <span className="text-ink-2">→ {ACTION[c.post_action]}</span>}</li>))}</ul>
        </Card>)}
    </>
  );
}
