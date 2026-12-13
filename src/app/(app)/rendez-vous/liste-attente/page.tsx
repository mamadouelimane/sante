import { Card, Field, LinkButton, Notice, PageHeader, Select } from "@/components/ui";
import { Submit } from "@/components/submit";
import { dateTimeFr, fullName } from "@/lib/format";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { FRONT } from "@/lib/types";
import { answerSlot, offerSlot, setWaitlist } from "./actions";

type Appointment = {
  id: string; doctor_id: string; start_at: string; end_at: string; status: string;
  patient: { first_name: string; last_name: string; phone: string | null } | null;
  doctor: { full_name: string } | null;
};
type Offer = { id: string; channel: string; status: string; expires_at: string; slot: { id: string; start_at: string } | null };
type Entry = { id: string; appointment: Appointment | null; offers: Offer[] };

const duration = (a: { start_at: string; end_at: string }) => Date.parse(a.end_at) - Date.parse(a.start_at);
const appointmentFields = "id, doctor_id, start_at, end_at, status, patient:patients(first_name,last_name,phone), doctor:profiles(full_name)";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(FRONT);
  const { rendezvous, erreur, ok } = await searchParams;
  const db = await createClient();
  const now = new Date().toISOString();
  const [entriesResult, selectedResult, slotsResult, absencesResult] = await Promise.all([
    db.from("appointment_waitlist").select(`id, appointment:appointments!inner(${appointmentFields}), offers:appointment_slot_offers(id,channel,status,expires_at,slot:appointments(id,start_at))`)
      .is("closed_at", null).eq("appointment.status", "prevu").gt("appointment.start_at", now).order("created_at").limit(100),
    rendezvous && /^[a-f0-9-]{36}$/i.test(rendezvous)
      ? db.from("appointments").select(appointmentFields).eq("id", rendezvous).eq("status", "prevu").gt("start_at", now).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    db.from("appointments").select("id,doctor_id,start_at,end_at").eq("status","annule").gt("start_at",now).order("start_at").limit(250),
    db.from("doctor_absences").select("doctor_id,start_date,end_date").gte("end_date",now.slice(0,10)),
  ]);
  const slots = slotsResult.data ?? [];
  const slotIds = [...new Set([
    ...slots.map((slot) => slot.id),
    ...((entriesResult.data ?? []) as unknown as Entry[]).flatMap((entry) =>
      entry.offers.flatMap((offer) => offer.slot ? [offer.slot.id] : [])),
  ])];
  const availability = slotIds.length
    ? await db.rpc("staff_available_appointment_offers", { p_slots: slotIds })
    : { data: [], error: null };
  const available = new Set<string>(availability.data ?? []);
  const hasAbsence = (a: Appointment) => absencesResult.data?.some((absence) =>
    absence.doctor_id === a.doctor_id && a.start_at.slice(0,10) >= absence.start_date &&
    a.start_at.slice(0,10) <= absence.end_date);
  const entries = ((entriesResult.data ?? []) as unknown as Entry[]).filter(({ appointment }) =>
    appointment?.status === "prevu" && Date.parse(appointment.start_at) > Date.parse(now));
  const selected = selectedResult.data as unknown as Appointment | null;
  const selectedAbsence = selected && hasAbsence(selected);
  const loadingError = entriesResult.error || selectedResult.error || slotsResult.error || absencesResult.error || availability.error;

  return <>
    <PageHeader title="Liste d’attente des rendez-vous" subtitle="Proposez un créneau plus tôt ou un report pour absence du praticien."
      actions={<LinkButton href="/rendez-vous" variant="secondary">Retour à l’agenda</LinkButton>} />
    {ok && <Notice tone="ok">Suivi enregistré.</Notice>}
    {erreur && <Notice tone="warn">Action impossible. Vérifiez que le rendez-vous et le créneau sont encore disponibles.</Notice>}
    {loadingError && <Notice tone="warn">Impossible de charger toutes les données de la liste d’attente.</Notice>}
    {selected && <Card title={selectedAbsence ? "Préparer un report pour absence" : "Inscrire en liste d’attente"} className="mb-5">
      <p className="mb-3">{selected.patient ? fullName(selected.patient) : "Patient"} · {dateTimeFr(selected.start_at)}</p>
      <form action={setWaitlist.bind(null, selected.id, true)}><Submit>{selectedAbsence ? "Ajouter aux rendez-vous à reporter" : "Inscrire avec l’accord du patient"}</Submit></form>
    </Card>}
    {!loadingError && entries.length === 0 && <Notice tone="info">Aucune demande active. Depuis l’agenda, choisissez « Créneau plus tôt » sur un rendez-vous prévu.</Notice>}
    <div className="grid gap-4">
      {entries.map(({ id, appointment, offers }) => {
        if (!appointment) return null;
        const absence = hasAbsence(appointment);
        const activeOffer = offers.find((o) => o.status === "pending" && Date.parse(o.expires_at) > Date.parse(now));
        const pending = activeOffer && (loadingError || (activeOffer.slot && available.has(activeOffer.slot.id))) ? activeOffer : null;
        const options = slots.filter((s) => s.doctor_id === appointment.doctor_id && available.has(s.id)
          && (absence || Date.parse(s.end_at) <= Date.parse(appointment.start_at)) && duration(s) === duration(appointment));
        return <Card key={id} title={appointment.patient ? fullName(appointment.patient) : "Patient"}>
          <p className="mb-2 text-sm">{appointment.doctor?.full_name} · Rendez-vous actuel le {dateTimeFr(appointment.start_at)}</p>
          {appointment.patient?.phone && <p className="mb-2"><a className="text-primary underline" href={`tel:${appointment.patient.phone}`}>{appointment.patient.phone}</a></p>}
          {absence && <Notice tone="warn">Praticien absent. Un report vers un créneau compatible peut être proposé.</Notice>}
          {!pending && activeOffer && !loadingError && <p className="mb-2 text-sm">Le créneau proposé est devenu indisponible. Vous pouvez faire une nouvelle proposition.</p>}
          {pending ? <>
            <p className="mb-2">Créneau proposé le {pending.slot ? dateTimeFr(pending.slot.start_at) : "—"}. Réponse attendue avant le {dateTimeFr(pending.expires_at)}. La disponibilité est vérifiée au moment de confirmer.</p>
            {pending.channel === "portail" ? <p>Envoyé dans « Mes messages ». Le patient répond dans son espace.</p> : <form className="flex flex-wrap gap-2" action={answerSlot.bind(null, pending.id)}>
              <Submit name="response" value="accept">Accord recueilli · déplacer le rendez-vous</Submit>
              <Submit name="response" value="decline" variant="secondary">Refus · garder le rendez-vous</Submit>
            </form>}
          </> : !loadingError && (options.length ? (
            <form action={offerSlot.bind(null, id)} className="grid gap-3 sm:grid-cols-2">
              <Field label="Créneau libéré"><Select name="slot" required defaultValue="">
                <option value="" disabled>Choisir un créneau</option>
                {options.map((s) => <option value={s.id} key={s.id}>{dateTimeFr(s.start_at)}</option>)}
              </Select></Field>
              <Field label="Canal de contact"><Select name="channel" required defaultValue="portail">
                <option value="portail">Envoyer dans le portail patient</option><option value="telephone">Téléphone</option><option value="guichet">Guichet</option>
              </Select></Field>
              <Submit>Enregistrer la proposition</Submit>
            </form>
          ) : <p>Aucun créneau compatible avec ce praticien et la durée du rendez-vous.</p>)}
          <form className="mt-3" action={setWaitlist.bind(null, appointment.id, false)}>
            <Submit variant="ghost">Retirer de la liste</Submit>
          </form>
        </Card>;
      })}
    </div>
  </>;
}
