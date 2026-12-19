import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, Field, Input, Notice, PageHeader, Select, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { GeoButton } from "@/components/geo-button";
import { SamuGpsSharing, SamuLiveTracking } from "@/components/samu-live-tracking";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr, timeFr } from "@/lib/format";
import { AMB_KIND, CALL_STATUS, DECISION, OUTCOME, PRIORITY, minutes, osm } from "@/lib/samu";
import { arrive, dispatch, prealert, reassignVehicle, regulate, sendPosition, step, updateTransportEta } from "../../actions";
import { PATHWAYS } from "@/lib/er-pathways";

export const metadata = { title: "Appel d'urgence" };
export const dynamic = "force-dynamic";
const OK: Record<string, string> = { prealerte: "Pré-alerte envoyée aux urgences.",
  pris: "Appel enregistré : régulez-le maintenant.", regule: "Appel régulé.", engage: "Ambulance engagée.", sur_place: "Équipe sur place.",
  transport: "Transport en cours.", clos: "Intervention terminée.", annule: "Appel annulé.", arrive: "Patient arrivé : la venue aux urgences est créée.", position: "Position de l'ambulance mise à jour.",
  reaffecte: "Ambulance remplacée. Le véhicule initial est indisponible.",
  eta: "Heure d’arrivée estimée mise à jour.",
};
type VehicleChange = { id: string; reason: string; phase: string; changed_at: string;
  previous: { call_sign: string } | null; replacement: { call_sign: string } | null; author: { full_name: string } | null };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const me = await requireRole(["admin", "medecin", "infirmier", "accueil", "direction"]);
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: c } = await supabase.from("emergency_calls").select("*, amb:ambulances(id, call_sign, kind, crew, lat, lng, position_at), reg:profiles!emergency_calls_regulated_by_fkey(full_name)").eq("id", id).maybeSingle();
  if (!c) notFound();
  const handover = c.er_visit_id ? await supabase.from("ambulance_handover_receipts")
    .select("received_at").eq("call_id", id).maybeSingle() : { data: null, error: null };
  const { data: free } = await supabase.from("ambulances").select("id, call_sign, kind").eq("active", true).eq("status", "disponible").order("call_sign");
  const amb = c.amb as { id: string; call_sign: string; kind: string; crew: string | null; lat: number | null; lng: number | null; position_at: string | null } | null;
  const act = can(me, ["admin", "medecin", "infirmier", "accueil"]);
  const regulator = can(me, ["admin", "medecin", "infirmier"]);
  const underway = ["engage", "sur_place", "transport"].includes(c.status);
  const { data: changes, error: changesError } = await supabase.from("samu_vehicle_reassignments")
    .select("id, reason, phase, changed_at, previous:ambulances!previous_vehicle(call_sign), replacement:ambulances!replacement_vehicle(call_sign), author:profiles!changed_by(full_name)")
    .eq("call_id", id).order("changed_at", { ascending: false });
  const steps: [string, string | null][] = [["Appel reçu", c.received_at], ["Régulé", c.regulated_at], ["Ambulance engagée", c.dispatched_at], ["Sur place", c.on_scene_at], ["Transport", c.transport_at], ["Arrivée aux urgences", c.arrived_at]];
  const ambSelect = (
    <Select name="ambulance_id" aria-label="Ambulance" defaultValue="">
      <option value="">Choisir une ambulance disponible…</option>
      {(free ?? []).map((a) => <option key={a.id} value={a.id}>{a.call_sign} ({AMB_KIND[a.kind]})</option>)}
    </Select>
  );
  return (
    <>
      <PageHeader title={`Appel n° ${c.number}`} subtitle={`${c.complaint} · reçu à ${timeFr(c.received_at)}`}
        actions={<><Badge tone={CALL_STATUS[c.status].tone}>{CALL_STATUS[c.status].label}</Badge><Link href="/samu" className="text-sm text-primary">← Régulation</Link></>} />
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}{sp.ok === "arrive" && c.er_visit_id ? <> <Link href={`/urgences/${c.er_visit_id}#remise-ambulance`} className="font-semibold underline">Voir aux urgences</Link></> : null}</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="flex flex-col gap-6 lg:col-span-2">
          <Card title="Appel">
            <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
              <div><dt className="text-muted">Lieu</dt><dd className="font-semibold">{c.address}{c.lat !== null && c.lng !== null && <> · <a className="text-primary underline" target="_blank" rel="noopener noreferrer" href={osm(Number(c.lat), Number(c.lng))}>carte</a></>}</dd></div>
              <div><dt className="text-muted">Motif</dt><dd className="font-semibold">{c.complaint}</dd></div>
              <div><dt className="text-muted">Victime</dt><dd>{c.patient_name ?? "Non renseignée"}{c.age_years !== null ? `, ${c.age_years} ans` : ""}{c.sex ? `, ${c.sex}` : ""}{c.victims > 1 ? ` (${c.victims} victimes)` : ""}</dd></div>
              <div><dt className="text-muted">Appelant</dt><dd>{c.caller_name ?? "—"}{c.caller_phone ? <> · <a href={`tel:${c.caller_phone}`} className="text-primary">{c.caller_phone}</a></> : ""}</dd></div>
              {c.priority && <div><dt className="text-muted">Priorité</dt><dd><Badge tone={PRIORITY[c.priority].tone}>{c.priority}</Badge> {PRIORITY[c.priority].text}</dd></div>}
              {c.decision && <div><dt className="text-muted">Décision</dt><dd>{DECISION[c.decision]}{(c.reg as { full_name: string } | null) ? ` (${(c.reg as { full_name: string }).full_name})` : ""}</dd></div>}
              {c.advice && <div className="sm:col-span-2"><dt className="text-muted">Conseil donné</dt><dd>{c.advice}</dd></div>}
              {c.outcome && <div><dt className="text-muted">Issue</dt><dd>{OUTCOME[c.outcome]}</dd></div>}
              {c.notes && <div className="sm:col-span-2"><dt className="text-muted">Notes</dt><dd className="whitespace-pre-line">{c.notes}</dd></div>}
            </dl>
          </Card>

          {c.er_visit_id && <Card title="Transmission aux urgences">
            <Link href={`/urgences/${c.er_visit_id}`} className="text-primary underline">Ouvrir le passage lié</Link>
            {handover.error ? <Notice tone="danger">Confirmation indisponible.</Notice> : handover.data ?
              <p className="mt-2 text-sm">Remise confirmée le {dateTimeFr(handover.data.received_at)}.</p> :
              <p className="mt-2 text-sm">En attente de confirmation dans le passage aux urgences.</p>}
          </Card>}

          {regulator && !["arrive", "clos", "annule"].includes(c.status) && (
            <Card title="Pré-alerte des urgences">
              {c.prealert && <p className="mb-2 text-sm" data-prealert={c.prealert}><Badge tone="danger">Filière {PATHWAYS[c.prealert].label}</Badge>{c.onset_at ? ` · début à ${timeFr(c.onset_at)}` : ""}</p>}
              {c.prealert && c.prealert_eta && <p className="mb-2 text-sm">Arrivée estimée à {timeFr(c.prealert_eta)}</p>}
              {c.prealert_received_at && <p className="mb-2 text-sm">Réception confirmée à {timeFr(c.prealert_received_at)} · {c.prealert_destination}</p>}
              <form action={prealert.bind(null, id)} className="flex flex-wrap items-end gap-2" data-prealert-form>
                <Field label="Filière"><Select name="kind" defaultValue={c.prealert ?? ""}><option value="">Aucune</option>{Object.entries(PATHWAYS).map(([k, d]) => <option key={k} value={k}>{d.label}</option>)}</Select></Field>
                <Field label="Début des symptômes"><Input type="datetime-local" name="onset_at" defaultValue={c.onset_at ? new Date(c.onset_at).toISOString().slice(0, 16) : ""} /></Field>
                <Field label="Arrivée estimée dans (minutes)"><Input type="number" name="eta_minutes" min={1} max={720} /></Field>
                <Field label="Besoins à préparer"><Input name="needs" maxLength={500} defaultValue={c.prealert_needs ?? ""} /></Field>
                <Submit variant="secondary">Pré-alerter</Submit>
              </form>
              <p className="mt-2 text-xs text-muted">La filière s&apos;ouvre automatiquement à l&apos;arrivée du patient aux urgences, chronomètre déjà lancé.</p>
            </Card>
          )}

          {act && c.status === "recu" && (
            <Card title="Régulation">
              {regulator ? (
                <form action={regulate.bind(null, id)} className="flex flex-col gap-3" data-reguler>
                  <div className="grid gap-2 sm:grid-cols-4">
                    {Object.entries(PRIORITY).map(([k, p]) => (
                      <label key={k} className="flex cursor-pointer flex-col rounded-lg border border-line p-2 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/5">
                        <span><input type="radio" name="priority" value={k} required /> <b>{k}</b></span><span className="text-xs text-muted">{p.text}</span>
                      </label>
                    ))}
                  </div>
                  <Field label="Décision"><Select name="decision" defaultValue="ambulance">{Object.entries(DECISION).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
                  <Field label="Conseil donné à l'appelant (obligatoire sans ambulance)"><Textarea name="advice" rows={2} /></Field>
                  <Submit>Valider la régulation</Submit>
                </form>
              ) : <p className="text-sm text-muted">La régulation est faite par un médecin ou un infirmier.</p>}
              <form action={dispatch.bind(null, id, true)} className="mt-4 flex flex-wrap items-end gap-2 border-t border-line pt-4" data-depart-reflexe>
                <div className="w-full min-w-0 sm:flex-1"><Field label="Détresse vitale évidente : départ réflexe (classe l'appel en P0)">{ambSelect}</Field></div>
                <Submit variant="danger">Départ réflexe</Submit>
              </form>
            </Card>
          )}

          {act && c.status === "regule" && (
            <Card title="Engager une ambulance">
              <form action={dispatch.bind(null, id, false)} className="flex flex-wrap items-end gap-2" data-engager>
                <div className="w-full min-w-0 sm:flex-1">{ambSelect}</div>
                <Submit>Engager</Submit>
              </form>
              {(free ?? []).length === 0 && <p className="mt-2 text-sm font-semibold text-danger">Aucune ambulance disponible.</p>}
            </Card>
          )}

          {act && ["engage", "sur_place", "transport"].includes(c.status) && (
            <Card title="Intervention">
              <div className="flex flex-col gap-4" data-intervention>
                {c.status === "engage" && <form action={step.bind(null, id, "sur_place")} className="flex flex-wrap gap-2"><Input name="notes" placeholder="Bilan à l'arrivée (facultatif)" className="flex-1" /><Submit>Équipe sur place</Submit></form>}
                {c.status === "sur_place" && <form action={step.bind(null, id, "transport")} className="flex flex-wrap gap-2"><Input name="notes" placeholder="Bilan transmis à l'hôpital" className="flex-1" /><Submit>Départ vers l&apos;hôpital</Submit></form>}
                {c.status === "transport" && (
                  <form action={arrive.bind(null, id)} className="flex flex-wrap items-end gap-2" data-arrivee>
                    <Field label="Niveau de tri à l'arrivée"><Select name="triage" defaultValue={c.priority === "P0" || c.priority === "P1" ? "2" : "3"}>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>N{n}</option>)}</Select></Field>
                    <Submit>Arrivée aux urgences</Submit>
                  </form>
                )}
                {c.status !== "transport" && (
                  <details className="text-sm"><summary className="cursor-pointer text-muted">Terminer sans transport vers l&apos;hôpital</summary>
                    <form action={step.bind(null, id, "clos")} className="mt-2 flex flex-wrap gap-2">
                      <Select name="outcome" aria-label="Issue" defaultValue="soigne_sur_place">{["soigne_sur_place", "refus_transport", "transfere_ailleurs", "decede", "fausse_alerte"].map((k) => <option key={k} value={k}>{OUTCOME[k]}</option>)}</Select>
                      <Input name="notes" placeholder="Précisions" className="flex-1" /><Submit variant="secondary">Terminer</Submit>
                    </form>
                  </details>
                )}
              </div>
            </Card>
          )}
          {act && ["recu", "regule", "engage"].includes(c.status) && (
            <details className="text-sm"><summary className="cursor-pointer text-muted">Annuler l&apos;appel</summary>
              <form action={step.bind(null, id, "annule")} className="mt-2 flex gap-2"><Input name="notes" placeholder="Motif (obligatoire)" className="flex-1" /><Submit variant="secondary">Annuler l&apos;appel</Submit></form>
            </details>
          )}
        </div>

        <div className="flex flex-col gap-6">
          <Card title="Chronologie">
            <ol className="flex flex-col gap-2 text-sm" data-chrono>
              {steps.map(([l, t]) => <li key={l} className={`flex justify-between gap-2 ${t ? "" : "text-muted"}`}><span>{l}</span><span className="font-mono">{t ? `${timeFr(t)} (+${minutes(c.received_at, t)} min)` : "—"}</span></li>)}
            </ol>
            {c.closed_at && <p className="mt-2 text-xs text-muted">Terminé le {dateTimeFr(c.closed_at)}</p>}
          </Card>
          {amb && (
            <Card title={`Ambulance ${amb.call_sign}`}>
              <p className="text-sm">{AMB_KIND[amb.kind]}{amb.crew ? ` · ${amb.crew}` : ""}</p>
              {amb.lat !== null && amb.lng !== null && <a href={osm(Number(amb.lat), Number(amb.lng))} target="_blank" rel="noopener noreferrer" className="text-sm text-primary underline">Dernière position il y a {minutes(amb.position_at!)} min</a>}
              {act && underway && (
                <form action={sendPosition.bind(null, amb.id, `/samu/appel/${id}`)} className="mt-3"><GeoButton label="Envoyer la position de l'équipage" /></form>
              )}
              {underway && <div id="suivi-samu" className="mt-3"><SamuLiveTracking callId={id} /></div>}
              {act && underway && <SamuGpsSharing key={amb.id} callId={id} vehicleId={amb.id} />}
              {regulator && c.status === "transport" && <form action={updateTransportEta.bind(null, id)} className="mt-4 grid gap-2 border-t border-line pt-3">
                <Field label="Minutes restantes estimées"><Input type="number" name="remaining_minutes" min={1} max={360} required /></Field>
                <div><Submit>Actualiser l’arrivée estimée</Submit></div>
              </form>}
              {regulator && underway && <details className="mt-4 border-t border-line pt-3">
                <summary className="cursor-pointer font-semibold text-primary">Remplacer l’ambulance indisponible</summary>
                {free?.length ? <form action={reassignVehicle.bind(null, id, amb.id)} className="mt-3 grid min-w-0 gap-3">
                  <Field label="Ambulance de remplacement"><Select name="replacement" required defaultValue="">
                    <option value="">Choisir un véhicule disponible</option>
                    {free.map(a => <option key={a.id} value={a.id}>{a.call_sign} ({AMB_KIND[a.kind]})</option>)}
                  </Select></Field>
                  <Field label="Motif de l’indisponibilité"><Textarea name="reason" required minLength={3} maxLength={500} rows={2} /></Field>
                  <div><Submit>Réaffecter l’intervention</Submit></div>
                </form> : <p className="mt-2 text-sm">Aucun véhicule de remplacement disponible.</p>}
              </details>}
            </Card>
          )}
          {(changesError || !!changes?.length) && <Card title="Réaffectations d’ambulance">
            {changesError ? <Notice tone="danger">Historique indisponible.</Notice> : <ul className="space-y-2 break-words text-sm">
              {((changes ?? []) as unknown as VehicleChange[]).map(change => <li key={change.id}>
                <strong>{change.previous?.call_sign} → {change.replacement?.call_sign}</strong>
                <p>{dateTimeFr(change.changed_at)} · {CALL_STATUS[change.phase]?.label} · {change.author?.full_name}</p>
                <p className="whitespace-pre-wrap">{change.reason}</p>
              </li>)}
            </ul>}
          </Card>}
        </div>
      </div>
    </>
  );
}
