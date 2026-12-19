import Link from "next/link";
import { Badge, Card, Field, Input, Notice, PageHeader, Select } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { fullName } from "@/lib/format";
import { ALDRETE, pacuReady, type PacuObs } from "@/lib/theatre-steps";
import { addPacuObs, receivePacuHandover, releasePacuPatient } from "./actions";

export const dynamic = "force-dynamic";
type S = { id: string; procedure: string; out_room_at: string | null; pacu_in_at: string | null; pacu_out_at: string | null; anesthesia: string | null;
  patient: { first_name: string; last_name: string; file_number: string; allergies: string[] | null } | null; theatre: { name: string } | null };
type O = PacuObs & { surgery_id: string; sys: number | null; dia: number | null; hr: number | null; spo2: number | null; temp: number | null };
const hm = (d: string) => new Date(d).toISOString().slice(11, 16);
const mins = (a: string, b = Date.now()) => Math.round((b - +new Date(a)) / 60_000);
const DEST: Record<string, string> = { service: "Retour dans le service", ambulatoire: "Chirurgie ambulatoire (sortie à domicile)", reanimation: "Réanimation", autre: "Autre" };

/**
 * Salle de réveil (SSPI) : patients à accueillir et présents, surveillances (Aldrete détaillé, douleur, nausées, constantes)
 * toutes les 15 minutes, critères de sortie affichés et vérifiés en base, sortie tracée avec sa destination.
 */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const day = new Date().toISOString().slice(0, 10), since = new Date(Date.now() - 36 * 3600_000).toISOString();
  const { data: raw } = await supabase.from("surgeries").select("id, procedure, out_room_at, pacu_in_at, pacu_out_at, anesthesia, patient:patients(first_name, last_name, file_number, allergies), theatre:theatres(name)")
    .neq("status", "annulee").gte("scheduled_at", since).not("out_room_at", "is", null).order("out_room_at");
  const all = (raw ?? []) as unknown as S[];
  const toAdmit = all.filter((s) => !s.pacu_in_at && !s.pacu_out_at);
  const present = all.filter((s) => s.pacu_in_at && !s.pacu_out_at);
  const out = all.filter((s) => s.pacu_out_at && s.pacu_out_at.slice(0, 10) === day);
  const ids = present.map((s) => s.id);
  const { data: handovers, error: handoverError } = ids.length
    ? await supabase.from("pacu_handovers").select("surgery_id, received_at, note").in("surgery_id", ids)
    : { data: [], error: null };
  const handoverBySurgery = new Map((handovers ?? []).map((handover) => [handover.surgery_id, handover]));
  const { data: obsRaw } = ids.length ? await supabase.from("pacu_observations").select("surgery_id, at, aldrete, activity, respiration, circulation, consciousness, saturation, pain, nausea, sys, dia, hr, spo2, temp").in("surgery_id", ids).order("at", { ascending: false }) : { data: [] };
  const obsBy = new Map<string, O[]>();
  for (const o of (obsRaw ?? []) as O[]) obsBy.set(o.surgery_id, [...(obsBy.get(o.surgery_id) ?? []), o]);
  const avg = out.length ? Math.round(out.reduce((t, s) => t + mins(s.pacu_in_at!, +new Date(s.pacu_out_at!)), 0) / out.length) : null;
  const name = (s: S) => s.patient ? fullName(s.patient) : "Patient";
  return (
    <>
      <PageHeader title="Salle de réveil (SSPI)" subtitle={`${present.length} patient(s) présent(s) · ${toAdmit.length} à accueillir · ${out.length} sorti(s) aujourd'hui${avg !== null ? ` · séjour moyen ${avg} min` : ""}`}
        actions={<Link className="text-sm text-primary" href="/bloc/temps-reel">Bloc en temps réel</Link>} />
      {sp.ok === "surveillance" && <Notice tone="ok">Surveillance enregistrée.</Notice>}
      {sp.ok === "sortie" && <Notice tone="ok">Sortie de salle de réveil enregistrée.</Notice>}
      {sp.ok === "transmission" && <Notice tone="ok">Réception de la transmission confirmée.</Notice>}
      {handoverError && <Notice tone="danger">Historique des transmissions indisponible.</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      {toAdmit.length > 0 && (
        <Card title="À accueillir (sortis de salle d'opération)">
          <ul className="divide-y divide-line">{toAdmit.map((s) => (
            <li key={s.id} id={`s-${s.id}`} className="scroll-mt-24 flex flex-wrap items-center gap-3 py-2" data-admit={s.patient?.file_number} data-admit-id={s.id}>
              <span className="font-medium">{name(s)}</span><span className="text-sm text-ink-2">{s.procedure}{s.theatre ? ` · ${s.theatre.name}` : ""}</span>
              <span className="text-xs text-muted">sorti de salle à {hm(s.out_room_at!)}</span>
              <HandoverForm surgery={s.id} />
            </li>))}</ul>
        </Card>)}
      {!present.length && !toAdmit.length && <Notice tone="info">Aucun patient en salle de réveil.</Notice>}
      {present.map((s) => {
        const obs = obsBy.get(s.id) ?? []; const last = obs[0];
        const handover = handoverBySurgery.get(s.id);
        const why = pacuReady(last); const due = last ? mins(last.at) >= 15 : true;
        return (
          <section key={s.id} id={`s-${s.id}`} className="scroll-mt-24" data-pacu={s.patient?.file_number} data-pacu-id={s.id}>
            <Card title={`${name(s)} · ${s.procedure}`} actions={why.length ? <Badge tone="warn">sortie pas encore possible</Badge> : <Badge tone="ok">critères de sortie atteints</Badge>}>
              <p className="text-sm">Entré à {hm(s.pacu_in_at!)} · depuis {mins(s.pacu_in_at!)} min{s.anesthesia ? ` · anesthésie ${s.anesthesia}` : ""}
                {s.patient?.allergies?.length ? <> · <span className="font-semibold text-danger">allergies : {s.patient.allergies.join(", ")}</span></> : null}</p>
              {handover ? <p className="mt-2 whitespace-pre-wrap text-sm">Transmission reçue à {hm(handover.received_at)} · {handover.note}</p>
                : !handoverError && <HandoverForm surgery={s.id} />}
              {last ? <p className="mt-1 text-sm" data-last-obs>Dernière évaluation à {hm(last.at)} : <b>Aldrete {last.aldrete}/10</b> ({ALDRETE.map(([k, l]) => `${l} ${last[k]}`).join(", ")}){last.pain !== null ? ` · EVA ${last.pain}` : ""}{last.nausea !== null ? ` · nausées ${last.nausea}` : ""}
                {last.sys ? ` · PA ${last.sys}/${last.dia ?? "?"}` : ""}{last.hr ? ` · FC ${last.hr}` : ""}{last.spo2 ? ` · SpO₂ ${last.spo2} %` : ""}</p> : null}
              {why.length > 0 && <p className="mt-1 text-sm text-warn" data-why>À obtenir avant la sortie : {why.join(", ")}.</p>}
              {due && <p className="mt-1 text-sm font-semibold text-danger" data-due>{last ? `Surveillance attendue (dernière il y a ${mins(last.at)} min)` : "Première évaluation à faire"}</p>}
              {obs.length > 1 && <p className="mt-1 text-xs text-muted">Évolution de l&apos;Aldrete : {[...obs].reverse().map((o) => `${hm(o.at)} ${o.aldrete}`).join(" → ")}</p>}
              <details className="mt-3" open={due}>
                <summary className="cursor-pointer text-sm font-semibold">Nouvelle surveillance</summary>
                <form action={addPacuObs.bind(null, s.id)} className="mt-2 grid gap-3 md:grid-cols-3" data-obs-form>
                  {ALDRETE.map(([k, l, opts]) => (
                    <Field key={k} label={l}><Select name={k} required defaultValue=""><option value="" disabled>Choisir…</option>{opts.map((o, i) => <option key={i} value={i}>{i} — {o}</option>)}</Select></Field>))}
                  <Field label="Douleur (EVA 0–10)"><Input type="number" name="pain" min={0} max={10} /></Field>
                  <Field label="Nausées (0 aucune – 3 vomissements)"><Input type="number" name="nausea" min={0} max={3} /></Field>
                  <Field label="PA systolique / diastolique"><div className="flex gap-1"><Input type="number" name="sys" aria-label="Systolique" /><Input type="number" name="dia" aria-label="Diastolique" /></div></Field>
                  <Field label="FC"><Input type="number" name="hr" /></Field>
                  <Field label="SpO₂ (%)"><Input type="number" name="spo2" /></Field>
                  <Field label="Température"><Input name="temp" inputMode="decimal" /></Field>
                  <Field label="Remarque" className="md:col-span-2"><Input name="note" /></Field>
                  <div className="self-end"><Submit>Enregistrer</Submit></div>
                </form>
              </details>
              <form action={releasePacuPatient.bind(null, s.id)} className="mt-3 flex flex-wrap items-end gap-3 border-t border-line pt-3" data-release-form>
                <Field label="Destination"><Select name="destination" defaultValue="service">{Object.entries(DEST).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
                <Field label="Transmission"><Input name="note" placeholder="Consignes pour le service" /></Field>
                <Submit variant={why.length ? "secondary" : "primary"}>Sortie de salle de réveil</Submit>
              </form>
            </Card>
          </section>);
      })}
    </>
  );
}

function HandoverForm({ surgery }: { surgery: string }) {
  return <form action={receivePacuHandover.bind(null, surgery)} className="my-2 flex flex-wrap items-end gap-2">
    <Field label="Points transmis par le bloc"><Input name="note" required minLength={3} maxLength={1000} /></Field>
    <Submit variant="secondary">Confirmer la réception en SSPI</Submit>
  </form>;
}
