import Link from "next/link";
import { Badge, Button, Card, Field, Input, LinkButton, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { fullName, timeFr, todayISO } from "@/lib/format";
import { APPT_STATUS } from "@/lib/labels";
import { FRONT } from "@/lib/types";
import { createAppointment, reallocateAppointment, setAppointmentStatus } from "./actions";

export const metadata = { title: "Rendez-vous" };
const OK: Record<string, string> = { reattribue: "Créneau réattribué et accord enregistré.", cree: "Rendez-vous créé.", arrive: "Patient arrivé : il est en salle d'attente.", annule: "Rendez-vous annulé.", absent: "Patient noté absent." };
const ERR: Record<string, string> = { champs: "Choisissez le patient, le médecin, la date et l'heure.", chevauchement: "Ce médecin a déjà un rendez-vous sur ce créneau." };

function shift(date: string, days: number) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(FRONT);
  const sp = await searchParams;
  const supabase = await createClient();
  const date = /^\d{4}-\d{2}-\d{2}$/.test(sp.date ?? "") ? sp.date : todayISO();
  const doctorFilter = sp.medecin ?? "";

  const { data: doctors } = await supabase.from("profiles").select("id, full_name").eq("role", "medecin").eq("active", true).order("full_name");
  let query = supabase.from("appointments")
    .select("id, start_at, end_at, status, reason, source, patient:patients(id, first_name, last_name, phone), doctor:profiles(id, full_name)")
    .gte("start_at", `${date}T00:00:00Z`).lte("start_at", `${date}T23:59:59Z`).order("start_at");
  if (doctorFilter) query = query.eq("doctor_id", doctorFilter);
  const { data } = await query;
  type A = { id: string; start_at: string; end_at: string; status: string; reason: string | null; source: string; patient: { id: string; first_name: string; last_name: string; phone: string | null } | null; doctor: { id: string; full_name: string } | null };
  const appts = (data ?? []) as unknown as A[];
  const cancelled = appts.filter((a) => a.status === "annule" && Date.parse(a.start_at) > Date.now());
  const { data: allocations } = cancelled.length ? await supabase.from("appointment_reallocations").select("original_id").in("original_id", cancelled.map((a) => a.id)) : { data: [] };
  const used = new Set((allocations ?? []).map((a) => a.original_id));
  const slot = cancelled.find((a) => a.id === sp.creneau && !used.has(a.id));

  // panneau « nouveau RDV »
  const showNew = sp.nouveau === "1" || !!slot;
  const newParams = new URLSearchParams({ nouveau: "1", date, ...(slot ? { creneau: slot.id } : {}) });
  let chosen: { id: string; first_name: string; last_name: string; file_number: string } | null = null;
  let matches: { id: string; first_name: string; last_name: string; file_number: string }[] = [];
  if (showNew && sp.patient) {
    const { data: p } = await supabase.from("patients").select("id, first_name, last_name, file_number").eq("id", sp.patient).maybeSingle();
    chosen = p;
  } else if (showNew && sp.q) {
    const safe = sp.q.replace(/[%,()]/g, " ");
    const { data: m } = await supabase.from("patients").select("id, first_name, last_name, file_number")
      .or(`last_name.ilike.%${safe}%,first_name.ilike.%${safe}%,phone.ilike.%${safe}%,file_number.ilike.%${safe}%`).limit(8);
    matches = m ?? [];
  }

  const dayLabel = new Intl.DateTimeFormat("fr-FR", { dateStyle: "full", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`));

  return (
    <>
      <PageHeader title="Rendez-vous" subtitle={dayLabel}
        actions={<><LinkButton variant="secondary" href="/secretariat/agendas">Agenda hebdomadaire</LinkButton><LinkButton variant="secondary" href="/rendez-vous/liste-attente">Liste d’attente</LinkButton><LinkButton variant="secondary" href="/rendez-vous/planning">Planning</LinkButton><LinkButton variant="secondary" href="/rendez-vous/non-honores">Non honorés</LinkButton><LinkButton variant="secondary" href="/rendez-vous/rappels">Rappels SMS</LinkButton>{!showNew && <LinkButton href={`/rendez-vous?${newParams}`}>+ Nouveau rendez-vous</LinkButton>}</>} />
      {sp.ok && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger">{ERR[sp.erreur] ?? sp.erreur}</Notice>}

      {showNew && (
        <Card title={slot ? `Réattribuer le créneau de ${timeFr(slot.start_at)}` : "Nouveau rendez-vous"} className="mb-6" actions={<Link href={`/rendez-vous?date=${date}`} className="text-sm text-muted">Fermer</Link>}>
          {!chosen ? (
            <>
              <form className="flex gap-2">
                <input type="hidden" name="nouveau" value="1" /><input type="hidden" name="date" value={date} />
                {slot && <input type="hidden" name="creneau" value={slot.id} />}<Input name="q" defaultValue={sp.q ?? ""} placeholder="Rechercher le patient : nom, téléphone, n° de dossier" autoFocus />
                <Button variant="secondary" type="submit">Chercher</Button>
              </form>
              {sp.q && (
                <ul className="mt-3 divide-y divide-line rounded-lg border border-line text-sm">
                  {matches.length === 0 && <li className="px-3 py-3 text-muted">Aucun patient. <Link className="font-semibold text-primary" href="/patients/nouveau">Créer le dossier</Link></li>}
                  {matches.map((m) => (
                    <li key={m.id} className="flex items-center justify-between px-3 py-2">
                      <span><b>{fullName(m)}</b> <span className="text-muted">· {m.file_number}</span></span>
                      <Link className="font-semibold text-primary" href={`/rendez-vous?${newParams}&patient=${m.id}`}>Choisir</Link>
                    </li>
                  ))}
                </ul>
              )}
            </>
          ) : (
            slot ? (
            <form action={reallocateAppointment.bind(null, slot.id, date)} className="grid gap-4 sm:grid-cols-2">
              <input type="hidden" name="patient_id" value={chosen.id} />
              <p className="sm:col-span-2"><b>{fullName(chosen)}</b> · {chosen.file_number} · {slot.doctor?.full_name}</p>
              <Field label="Motif"><Input name="reason" maxLength={200} /></Field>
              <Field label="Accord du patient recueilli"><Select name="contact" required defaultValue="">
                <option value="" disabled>Choisir le canal</option>
                <option value="telephone">Par téléphone</option><option value="guichet">Au guichet</option>
              </Select></Field>
              <Submit>Enregistrer le nouveau rendez-vous</Submit>
            </form>
          ) : (<form action={createAppointment} className="grid gap-4 sm:grid-cols-3">
              <input type="hidden" name="patient_id" value={chosen.id} />
              <div className="sm:col-span-3 text-sm">Patient : <b>{fullName(chosen)}</b> <span className="text-muted">({chosen.file_number})</span> · <Link className="text-primary" href={`/rendez-vous?${newParams}`}>changer</Link></div>
              <Field label="Médecin">
                <Select name="doctor_id" required defaultValue={doctorFilter}>
                  <option value="">— Choisir —</option>
                  {(doctors ?? []).map((d) => <option key={d.id} value={d.id}>{d.full_name}</option>)}
                </Select>
              </Field>
              <Field label="Date"><Input type="date" name="date" required defaultValue={date} /></Field>
              <Field label="Heure"><Input type="time" name="time" required step={300} defaultValue="09:00" /></Field>
              <Field label="Durée (minutes)"><Input type="number" name="duration" min={5} max={240} step={5} defaultValue={20} /></Field>
              <Field label="Motif" className="sm:col-span-2"><Input name="reason" placeholder="Consultation, contrôle, résultats…" /></Field>
              <div className="sm:col-span-3"><Submit>Créer le rendez-vous</Submit></div>
            </form>
          ))}
          {(doctors ?? []).length === 0 && <p className="mt-3 text-sm text-warn">Aucun médecin actif. Ajoutez-en dans <Link className="underline" href="/parametres/personnel">Paramètres › Personnel</Link>.</p>}
        </Card>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <LinkButton variant="secondary" href={`?date=${shift(date, -1)}&medecin=${doctorFilter}`}>←</LinkButton>
        <LinkButton variant="secondary" href={`?date=${todayISO()}&medecin=${doctorFilter}`}>Aujourd&apos;hui</LinkButton>
        <LinkButton variant="secondary" href={`?date=${shift(date, 1)}&medecin=${doctorFilter}`}>→</LinkButton>
        <form className="ml-auto flex gap-2">
          <Input type="date" name="date" defaultValue={date} className="w-auto" aria-label="Date" />
          <Select name="medecin" defaultValue={doctorFilter} className="w-auto" aria-label="Médecin">
            <option value="">Tous les médecins</option>
            {(doctors ?? []).map((d) => <option key={d.id} value={d.id}>{d.full_name}</option>)}
          </Select>
          <Button variant="secondary" type="submit">Afficher</Button>
        </form>
      </div>

      <Table head={["Heure", "Patient", "Médecin", "Motif", "Statut", ""]} empty="Aucun rendez-vous ce jour-là.">
        {appts.map((a) => (
          <tr key={a.id}>
            <Td className="tabular-nums">{timeFr(a.start_at)}–{timeFr(a.end_at)}</Td>
            <Td>{a.patient ? <Link className="font-semibold text-primary" href={`/patients/${a.patient.id}`}>{fullName(a.patient)}</Link> : "—"}<div className="text-xs text-muted">{a.patient?.phone}</div></Td>
            <Td>{a.doctor?.full_name}</Td>
            <Td className="text-muted">{a.reason ?? "—"}{a.source !== "accueil" && <span className="ml-2 rounded bg-info-soft px-1.5 py-0.5 text-xs font-semibold text-info" data-en-ligne={a.source}>en ligne ({a.source === "ussd" ? "USSD" : "portail"})</span>}</Td>
            <Td><Badge tone={APPT_STATUS[a.status]?.tone}>{APPT_STATUS[a.status]?.label}</Badge></Td>
            <Td>
              {a.status === "annule" && Date.parse(a.start_at) > Date.now() && (used.has(a.id)
                ? <span className="text-sm text-muted">Créneau réattribué</span>
                : <Link className="text-primary underline" href={`/rendez-vous?date=${date}&creneau=${a.id}`}>Réattribuer</Link>)}
              {a.status === "prevu" && (
                <div className="flex flex-wrap justify-end gap-1">
                  {Date.parse(a.start_at) > Date.now() && <Link className="px-2 py-1 text-sm text-primary underline" href={`/rendez-vous/liste-attente?rendezvous=${a.id}`}>Créneau plus tôt</Link>}
                  <form action={setAppointmentStatus.bind(null, a.id, "arrive", date)}><Submit className="px-3 py-1" pendingText="…">Arrivé</Submit></form>
                  <form action={setAppointmentStatus.bind(null, a.id, "absent", date)}><Submit variant="ghost" className="px-2 py-1" pendingText="…">Absent</Submit></form>
                  <form action={setAppointmentStatus.bind(null, a.id, "annule", date)}><Submit variant="ghost" className="px-2 py-1" pendingText="…">Annuler</Submit></form>
                </div>
              )}
            </Td>
          </tr>
        ))}
      </Table>
    </>
  );
}
