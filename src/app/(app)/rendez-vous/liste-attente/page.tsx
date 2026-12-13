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
type Offer = { id: string; channel: string; status: string; expires_at: string; slot: { start_at: string } | null };
type Entry = { id: string; appointment: Appointment | null; offers: Offer[] };

const duration = (a: { start_at: string; end_at: string }) => Date.parse(a.end_at) - Date.parse(a.start_at);
const appointmentFields = "id, doctor_id, start_at, end_at, status, patient:patients(first_name,last_name,phone), doctor:profiles(full_name)";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(FRONT);
  const { rendezvous, erreur, ok } = await searchParams;
  const db = await createClient();
  const now = new Date().toISOString();
  const [entriesResult, selectedResult, slotsResult] = await Promise.all([
    db.from("appointment_waitlist").select(`id, appointment:appointments!inner(${appointmentFields}), offers:appointment_slot_offers(id,channel,status,expires_at,slot:appointments(start_at))`)
      .is("closed_at", null).eq("appointment.status", "prevu").gt("appointment.start_at", now).order("created_at").limit(100),
    rendezvous && /^[a-f0-9-]{36}$/i.test(rendezvous)
      ? db.from("appointments").select(appointmentFields).eq("id", rendezvous).eq("status", "prevu").gt("start_at", now).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    db.from("appointments").select("id,doctor_id,start_at,end_at").eq("status","annule").gt("start_at",now).order("start_at").limit(250),
  ]);
  const slots = slotsResult.data ?? [];
  const { data: used, error: usedError } = slots.length
    ? await db.from("appointment_reallocations").select("original_id").in("original_id", slots.map((s) => s.id))
    : { data: [], error: null };
  const usedIds = new Set(used?.map((s) => s.original_id));
  const entries = ((entriesResult.data ?? []) as unknown as Entry[]).filter(({ appointment }) =>
    appointment?.status === "prevu" && Date.parse(appointment.start_at) > Date.parse(now));
  const selected = selectedResult.data as unknown as Appointment | null;
  const loadingError = entriesResult.error || selectedResult.error || slotsResult.error || usedError;

  return <>
    <PageHeader title="Liste d’attente des rendez-vous" subtitle="Proposez un créneau plus tôt dans le portail patient, par téléphone ou au guichet."
      actions={<LinkButton href="/rendez-vous" variant="secondary">Retour à l’agenda</LinkButton>} />
    {ok && <Notice tone="ok">Suivi enregistré.</Notice>}
    {erreur && <Notice tone="warn">Action impossible. Vérifiez que le rendez-vous et le créneau sont encore disponibles.</Notice>}
    {loadingError && <Notice tone="warn">Impossible de charger toutes les données de la liste d’attente.</Notice>}
    {selected && <Card title="Inscrire en liste d’attente" className="mb-5">
      <p className="mb-3">{selected.patient ? fullName(selected.patient) : "Patient"} · {dateTimeFr(selected.start_at)}</p>
      <form action={setWaitlist.bind(null, selected.id, true)}><Submit>Inscrire avec l’accord du patient</Submit></form>
    </Card>}
    {!loadingError && entries.length === 0 && <Notice tone="info">Aucune demande active. Depuis l’agenda, choisissez « Créneau plus tôt » sur un rendez-vous prévu.</Notice>}
    <div className="grid gap-4">
      {entries.map(({ id, appointment, offers }) => {
        if (!appointment) return null;
        const pending = offers.find((o) => o.status === "pending" && Date.parse(o.expires_at) > Date.parse(now));
        const options = slots.filter((s) => s.doctor_id === appointment.doctor_id && !usedIds.has(s.id)
          && Date.parse(s.end_at) <= Date.parse(appointment.start_at) && duration(s) === duration(appointment));
        return <Card key={id} title={appointment.patient ? fullName(appointment.patient) : "Patient"}>
          <p className="mb-2 text-sm">{appointment.doctor?.full_name} · Rendez-vous actuel le {dateTimeFr(appointment.start_at)}</p>
          {appointment.patient?.phone && <p className="mb-2"><a className="text-primary underline" href={`tel:${appointment.patient.phone}`}>{appointment.patient.phone}</a></p>}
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
          ) : <p>Aucun créneau plus tôt disponible avec ce praticien pour la même durée.</p>)}
          <form className="mt-3" action={setWaitlist.bind(null, appointment.id, false)}>
            <Submit variant="ghost">Retirer de la liste</Submit>
          </form>
        </Card>;
      })}
    </div>
  </>;
}
