import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, Field, Input, Notice, PageHeader, Select, Table, Td, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { LineChart } from "@/components/line-chart";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr, fullName } from "@/lib/format";
import { addEvent, closeRecord, releasePacu, saveConsult, startRecord } from "./actions";

export const metadata = { title: "Anesthésie" };
const TECH: Record<string, string> = { generale: "Anesthésie générale", rachianesthesie: "Rachianesthésie", peridurale: "Péridurale", locoregionale: "Anesthésie locorégionale", locale: "Anesthésie locale", sedation: "Sédation" };
const OK: Record<string, string> = { cpa: "Consultation pré-anesthésique enregistrée.", debut: "Feuille d'anesthésie ouverte.", constantes: "Constantes enregistrées.", medicament: "Médicament enregistré.", evenement: "Événement enregistré.", fin: "Fin d'anesthésie : patient en salle de réveil.", sortie: "Sortie de salle de réveil autorisée." };
const hm = (s: string) => new Date(s).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Dakar" });

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const staff = await getStaff();
  if (!can(staff, ["admin", "medecin", "infirmier", "direction"])) notFound();
  const supabase = await createClient();
  const [{ data: s }, { data: cpa }, { data: rec }] = await Promise.all([
    supabase.from("surgeries").select("id, number, procedure, scheduled_at, status, patient:patients(first_name, last_name, file_number, allergies, blood_group)").eq("id", id).maybeSingle(),
    supabase.from("anesthesia_consults").select("*, by:profiles!anesthesia_consults_anesthetist_id_fkey(full_name)").eq("surgery_id", id).maybeSingle(),
    supabase.from("anesthesia_records").select("*, events:anesthesia_events(id, at, kind, sys, dia, hr, spo2, etco2, temp, drug, dose, route, note)").eq("surgery_id", id).maybeSingle(),
  ]);
  if (!s) notFound();
  const p = s.patient as unknown as { first_name: string; last_name: string; file_number: string; allergies: string[]; blood_group: string | null };
  const doctor = can(staff, ["admin", "medecin"]);
  const write = can(staff, ["admin", "medecin", "infirmier"]);
  type Ev = { id: string; at: string; kind: string; sys: number | null; dia: number | null; hr: number | null; spo2: number | null; etco2: number | null; temp: number | null; drug: string | null; dose: string | null; route: string | null; note: string | null };
  const events = ((rec?.events ?? []) as Ev[]).sort((a, b) => a.at.localeCompare(b.at));
  const vit = events.filter((e) => e.kind === "constantes");
  const t0 = rec?.induction_at ? new Date(rec.induction_at).getTime() : 0;
  const min = (e: Ev) => Math.round((new Date(e.at).getTime() - t0) / 60000);
  const c = cpa as Record<string, unknown> | null;
  return (
    <>
      <PageHeader title={`Anesthésie — intervention n° ${s.number}`} subtitle={`${fullName(p)} · ${p.file_number} · ${s.procedure} · ${dateTimeFr(s.scheduled_at)}`}
        actions={<Link className="text-sm text-primary" href={`/bloc/${id}`}>Retour à l&apos;intervention</Link>} />
      {sp.ok && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      {(p.allergies ?? []).length > 0 && <Notice tone="danger">Allergies : {p.allergies.join(", ")}</Notice>}

      <Card title="Consultation pré-anesthésique" className="mb-4" actions={c ? <span data-cpa><Badge tone={c.fit_for_surgery ? "ok" : "danger"}>ASA {String(c.asa)} · {c.fit_for_surgery ? "apte" : "non apte"}{c.difficult_airway ? " · intubation difficile" : ""}</Badge></span> : <Badge tone="warn">À faire</Badge>}>
        {doctor ? (
          <form action={saveConsult.bind(null, id)} className="grid gap-3 sm:grid-cols-4">
            <Field label="Poids (kg)"><Input name="weight" inputMode="decimal" defaultValue={(c?.weight as string) ?? ""} /></Field>
            <Field label="Taille (cm)"><Input name="height" inputMode="numeric" defaultValue={(c?.height as string) ?? ""} /></Field>
            <Field label="Classe ASA *"><Select name="asa" defaultValue={String(c?.asa ?? "")}><option value="">—</option>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>ASA {n}</option>)}</Select></Field>
            <Field label="Mallampati"><Select name="mallampati" defaultValue={String(c?.mallampati ?? "")}><option value="">—</option>{[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n}</option>)}</Select></Field>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="mouth_opening" value="1" defaultChecked={c?.mouth_opening_ok !== false} /> Ouverture de bouche normale</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="neck_mobility" value="1" defaultChecked={c?.neck_mobility_ok !== false} /> Mobilité cervicale normale</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="difficult_airway" value="1" defaultChecked={!!c?.difficult_airway} /> Intubation difficile prévisible</label>
            <Field label="Technique prévue"><Select name="technique" defaultValue={(c?.planned_technique as string) ?? "generale"}>{Object.entries(TECH).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
            <Field label="Antécédents" className="sm:col-span-2"><Input name="history" defaultValue={(c?.history as string) ?? ""} /></Field>
            <Field label="Traitements en cours" className="sm:col-span-2"><Input name="current_treatments" defaultValue={(c?.current_treatments as string) ?? ""} /></Field>
            <Field label="Consignes de jeûne"><Input name="fasting" defaultValue={(c?.fasting_instructions as string) ?? "Solides 6 h, liquides clairs 2 h"} /></Field>
            <Field label="Prémédication"><Input name="premedication" defaultValue={(c?.premedication as string) ?? ""} /></Field>
            <Field label="Culots commandés"><Input type="number" name="blood_ordered" min={0} defaultValue={(c?.blood_ordered as number) ?? 0} /></Field>
            <Field label="Conclusion"><Select name="fit" defaultValue={c?.fit_for_surgery === false ? "0" : "1"}><option value="1">Apte</option><option value="0">Non apte, à revoir</option></Select></Field>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="consent" value="1" defaultChecked={!!c?.consent} /> Consentement éclairé recueilli</label>
            <div className="flex items-end"><Submit variant="secondary">{c ? "Mettre à jour" : "Enregistrer la CPA"}</Submit></div>
          </form>
        ) : c ? <p className="text-sm">Technique prévue : {TECH[c.planned_technique as string]} · jeûne : {(c.fasting_instructions as string) ?? "—"}</p> : <p className="text-sm text-muted">Consultation à réaliser par le médecin anesthésiste.</p>}
      </Card>

      <Card title="Feuille d'anesthésie per-opératoire" className="mb-4">
        {!rec ? (write ? (
          <form action={startRecord.bind(null, id)} className="flex flex-wrap items-end gap-3">
            <Field label="Technique"><Select name="technique" defaultValue={(c?.planned_technique as string) ?? "generale"}>{Object.entries(TECH).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
            <Field label="Intubation / voies aériennes"><Input name="intubation" placeholder="Sonde 7,5, Cormack 1" /></Field>
            <Submit>Démarrer (induction maintenant)</Submit>
          </form>
        ) : <p className="text-sm text-muted">Pas encore commencée.</p>) : (
          <>
            <p className="mb-3 text-sm" data-feuille>{TECH[rec.technique ?? ""] ?? rec.technique} · induction {hm(rec.induction_at)}{rec.intubation ? ` · ${rec.intubation}` : ""}{rec.end_at ? ` · fin ${hm(rec.end_at)}` : " · en cours"}</p>
            {vit.length > 0 && (
              <LineChart title="Constantes per-opératoires" xLabel="minutes depuis l'induction" height={220} yMin={0}
                series={[{ name: "TA systolique", color: "#b42318", points: vit.filter((e) => e.sys).map((e) => ({ x: min(e), y: e.sys! })) },
                  { name: "TA diastolique", color: "#e08a7e", points: vit.filter((e) => e.dia).map((e) => ({ x: min(e), y: e.dia! })) },
                  { name: "Pouls", color: "#1d5fa8", points: vit.filter((e) => e.hr).map((e) => ({ x: min(e), y: e.hr! })) },
                  { name: "SpO₂", color: "#137a3f", points: vit.filter((e) => e.spo2).map((e) => ({ x: min(e), y: e.spo2! })) }]} />
            )}
            <Table head={["Heure", "Type", "Détail"]} empty="Aucune saisie.">
              {events.map((e) => (
                <tr key={e.id} data-evenement={e.kind}><Td className="tabular-nums">{hm(e.at)}</Td><Td className="text-sm">{e.kind}</Td>
                  <Td className="text-sm">{e.kind === "constantes" ? [e.sys && `TA ${e.sys}/${e.dia}`, e.hr && `FC ${e.hr}`, e.spo2 && `SpO₂ ${e.spo2} %`, e.etco2 && `EtCO₂ ${e.etco2}`, e.temp && `T° ${e.temp}`].filter(Boolean).join(" · ")
                    : e.kind === "medicament" ? `${e.drug} ${e.dose}${e.route ? ` (${e.route})` : ""}` : e.note}</Td></tr>
              ))}
            </Table>
            {write && !rec.end_at && (
              <div className="mt-4 grid gap-3 lg:grid-cols-3">
                <form action={addEvent.bind(null, id, rec.id, "constantes")} className="grid grid-cols-3 gap-2 rounded-lg border border-line p-3" data-form="constantes">
                  <Input name="sys" placeholder="TAS" inputMode="numeric" /><Input name="dia" placeholder="TAD" inputMode="numeric" /><Input name="hr" placeholder="FC" inputMode="numeric" />
                  <Input name="spo2" placeholder="SpO₂" inputMode="numeric" /><Input name="etco2" placeholder="EtCO₂" inputMode="numeric" /><Input name="temp" placeholder="T°" inputMode="decimal" />
                  <div className="col-span-3"><Submit variant="secondary" className="py-1">Constantes</Submit></div>
                </form>
                <form action={addEvent.bind(null, id, rec.id, "medicament")} className="grid grid-cols-2 gap-2 rounded-lg border border-line p-3" data-form="medicament">
                  <Input name="drug" placeholder="Propofol" className="col-span-2" /><Input name="dose" placeholder="150 mg" /><Input name="route" placeholder="IV" />
                  <div className="col-span-2"><Submit variant="secondary" className="py-1">Médicament</Submit></div>
                </form>
                <form action={addEvent.bind(null, id, rec.id, "evenement")} className="flex flex-col gap-2 rounded-lg border border-line p-3" data-form="evenement">
                  <Textarea name="note" required placeholder="Incision, hypotension traitée par éphédrine…" className="min-h-14" />
                  <Submit variant="secondary" className="py-1">Événement</Submit>
                </form>
              </div>
            )}
            {write && !rec.end_at && (
              <form action={closeRecord.bind(null, id, rec.id)} className="mt-4 grid gap-2 border-t border-line pt-4 sm:grid-cols-6">
                <Field label="Pertes sanguines (ml)"><Input name="blood_loss" inputMode="numeric" /></Field>
                <Field label="Remplissage (ml)"><Input name="fluids" inputMode="numeric" /></Field>
                <Field label="Diurèse (ml)"><Input name="urine" inputMode="numeric" /></Field>
                <Field label="Aldrete à l'arrivée en SSPI"><Input name="aldrete_in" inputMode="numeric" /></Field>
                <Field label="Incidents" className="sm:col-span-2"><Input name="incidents" /></Field>
                <div><Submit>Fin d&apos;anesthésie, transfert en salle de réveil</Submit></div>
              </form>
            )}
            {rec.end_at && (
              <div className="mt-4 border-t border-line pt-4 text-sm" data-sspi={rec.pacu_out_at ? "sorti" : "present"}>
                <p>Pertes sanguines {rec.blood_loss_ml ?? "—"} ml · remplissage {rec.fluids_ml ?? "—"} ml · diurèse {rec.urine_ml ?? "—"} ml{rec.incidents ? ` · ${rec.incidents}` : ""}</p>
                <p>Salle de réveil : entrée {rec.pacu_in_at ? hm(rec.pacu_in_at) : "—"} (Aldrete {rec.aldrete_in ?? "—"}/10){rec.pacu_out_at ? ` · sortie ${hm(rec.pacu_out_at)} (Aldrete ${rec.aldrete_out}/10)` : ""}</p>
                {write && !rec.pacu_out_at && (
                  <form action={releasePacu.bind(null, id, rec.id)} className="mt-2 flex items-end gap-2">
                    <Field label="Score d'Aldrete de sortie (≥ 9)"><Input name="aldrete_out" inputMode="numeric" required /></Field>
                    <Submit variant="secondary">Autoriser la sortie de SSPI</Submit>
                  </form>
                )}
              </div>
            )}
          </>
        )}
      </Card>
    </>
  );
}
