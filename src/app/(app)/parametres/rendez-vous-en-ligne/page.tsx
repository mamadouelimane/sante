import { Badge, Card, Notice, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { createClient } from "@/lib/supabase/server";
import { addSlot, deleteSlot, saveUssd, toggleSlot } from "./actions";
import { UssdForm } from "./ussd-form";

export const metadata = { title: "Rendez-vous en ligne" };
const WD = ["", "Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: docs }, { data: slots }, { data: ussd }] = await Promise.all([
    supabase.from("profiles").select("id, full_name").eq("role", "medecin").eq("active", true).order("full_name"),
    supabase.from("booking_slots").select("id, doctor_id, weekday, start_time, end_time, slot_min, active").order("weekday").order("start_time"),
    supabase.from("ussd_settings").select("service_code, active").maybeSingle(),
  ]);
  const name = (id: string) => docs?.find((d) => d.id === id)?.full_name ?? "Médecin inactif";
  return (
    <div className="flex flex-col gap-6">
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      {sp.ok && <Notice tone="ok">Plage enregistrée.</Notice>}
      <Notice tone="info">Les patients réservent eux-mêmes un créneau libre de ces plages depuis le portail patient ou par USSD. Les rendez-vous pris en ligne apparaissent dans l&apos;agenda avec la mention « en ligne ».</Notice>
      <Card title="Plages ouvertes à la réservation">
        <form action={addSlot} className="mb-4 flex flex-wrap items-end gap-3 text-sm">
          <label className="flex flex-col gap-1 font-medium">Médecin<select name="doctor_id" required className="rounded-lg border border-line px-3 py-2"><option value="">—</option>{(docs ?? []).map((d) => <option key={d.id} value={d.id}>{d.full_name}</option>)}</select></label>
          <fieldset className="flex flex-wrap gap-2"><legend className="mb-1 font-medium">Jours</legend>{WD.slice(1).map((w, i) => <label key={w} className="flex items-center gap-1"><input type="checkbox" name="weekday" value={i + 1} defaultChecked={i < 5} />{w.slice(0, 3)}</label>)}</fieldset>
          <label className="flex flex-col gap-1 font-medium">De<input type="time" name="start" defaultValue="08:00" className="rounded-lg border border-line px-3 py-2" /></label>
          <label className="flex flex-col gap-1 font-medium">À<input type="time" name="end" defaultValue="12:00" className="rounded-lg border border-line px-3 py-2" /></label>
          <label className="flex flex-col gap-1 font-medium">Créneau (min)<select name="slot_min" defaultValue="15" className="rounded-lg border border-line px-3 py-2">{[10, 15, 20, 30, 45, 60].map((m) => <option key={m}>{m}</option>)}</select></label>
          <Submit>Ajouter</Submit>
        </form>
        <Table head={["Médecin", "Jour", "Horaires", "Créneau", "État", ""]} empty="Aucune plage : la réservation en ligne est fermée.">
          {(slots ?? []).map((s) => (
            <tr key={s.id} data-plage={`${name(s.doctor_id)}|${s.weekday}`}>
              <Td>{name(s.doctor_id)}</Td><Td>{WD[s.weekday]}</Td><Td>{s.start_time.slice(0, 5)} – {s.end_time.slice(0, 5)}</Td><Td>{s.slot_min} min</Td>
              <Td><Badge tone={s.active ? "ok" : "neutral"}>{s.active ? "Ouverte" : "Fermée"}</Badge></Td>
              <Td><form className="flex gap-2">
                <Submit variant="secondary" className="px-2 py-1 text-xs" formAction={toggleSlot.bind(null, s.id, !s.active)}>{s.active ? "Fermer" : "Ouvrir"}</Submit>
                <Submit variant="ghost" className="px-2 py-1 text-xs" formAction={deleteSlot.bind(null, s.id)}>Supprimer</Submit>
              </form></Td>
            </tr>
          ))}
        </Table>
      </Card>
      <Card title="Service USSD">
        <p className="mb-3 text-sm text-muted">Pour les téléphones simples : le patient compose le code (ex. *123*45#), choisit le médecin, le jour et l&apos;heure. L&apos;agrégateur USSD appelle <code>/api/ussd</code> avec la clé ci-dessous (en-tête <code>X-USSD-Key</code>). Le patient est reconnu par son numéro de téléphone enregistré dans son dossier.</p>
        <UssdForm action={saveUssd} code={ussd?.service_code ?? ""} active={ussd?.active ?? true} configured={!!ussd} />
      </Card>
    </div>
  );
}
