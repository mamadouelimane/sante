import Link from "next/link";
import { Badge, Card, Field, Input, LinkButton, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { AutoRefresh } from "@/components/auto-refresh";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { timeFr } from "@/lib/format";
import { callNext, setRoom, ticketAction } from "./actions";

export const metadata = { title: "Salle d'attente" };
const OK: Record<string, string> = { salle: "Guichet / salle enregistré.", vide: "Personne en attente.", servi: "Ticket clos.", absent: "Ticket marqué absent.", rappeler: "Ticket rappelé à l'écran." };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "accueil", "caisse", "medecin", "infirmier", "direction"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const day = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Dakar" });
  const [{ data: me }, { data: tickets }, { data: deps }] = await Promise.all([
    supabase.from("profiles").select("room").eq("id", staff.id).single(),
    supabase.from("queue_tickets").select("id, prefix, number, status, created_at, called_at, counter, calls, called_by, preadmission, department:departments(name)").eq("day", day).order("created_at"),
    supabase.from("departments").select("id, name").eq("active", true).order("name"),
  ]);
  type T = { id: string; prefix: string; number: number; status: string; created_at: string; called_at: string | null; counter: string | null; calls: number; called_by: string | null; preadmission: boolean; department: { name: string } | null };
  const list = (tickets ?? []) as unknown as T[];
  const label = (t: T) => `${t.prefix}${String(t.number).padStart(3, "0")}`;
  const waiting = list.filter((t) => t.status === "attente");
  const mine = list.filter((t) => t.status === "appele" && t.called_by === staff.id);
  const desk = can(staff, ["admin", "accueil", "caisse"]);
  return (
    <>
      <AutoRefresh seconds={10} />
      <PageHeader title="Salle d'attente" subtitle={`${waiting.length} ticket(s) en attente · ${list.filter((t) => t.status === "servi").length} servi(s) aujourd'hui`}
        actions={<><LinkButton variant="secondary" href="/borne">Ouvrir la borne</LinkButton><LinkButton variant="secondary" href="/ecran-appel">Ouvrir l&apos;écran d&apos;appel</LinkButton><LinkButton variant="secondary" href="/salle-attente/temps">Temps d&apos;attente</LinkButton></>} />
      {sp.appel && <Notice tone="ok">Ticket <b>{sp.appel}</b> appelé vers {me?.room}.</Notice>}
      {sp.ok && <Notice tone="info">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="mb-6 grid gap-6 lg:grid-cols-2">
        <Card title="Mon guichet ou ma salle">
          <form action={setRoom} className="flex items-end gap-2">
            <Field label="Affiché sur l'écran d'appel"><Input name="room" defaultValue={me?.room ?? ""} placeholder={desk ? "Guichet 2" : "Salle 3"} required /></Field>
            <Submit variant="secondary">Enregistrer</Submit>
          </form>
          {!desk && <p className="mt-2 text-sm text-muted">Le bouton « Appeler » des <Link className="text-primary" href="/opd">consultations du jour</Link> affiche le n° de passage du patient vers cette salle.</p>}
        </Card>
        {desk && (
          <Card title="Appeler le ticket suivant">
            {!me?.room ? <p className="text-sm text-warn">Indiquez d&apos;abord votre guichet.</p> : (
              <form action={callNext} className="flex items-end gap-2">
                <Field label="Service"><Select name="department_id" defaultValue=""><option value="">Tous</option>{(deps ?? []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select></Field>
                <Submit>Appeler vers {me.room}</Submit>
              </form>
            )}
            {mine.map((t) => (
              <div key={t.id} className="mt-3 flex items-center gap-2 text-sm" data-ticket-appele={label(t)}>
                <b className="text-2xl">{label(t)}</b><span className="text-muted">appelé {t.calls} fois</span>
                <form action={ticketAction.bind(null, t.id, "rappeler")}><Submit variant="secondary" className="px-2 py-1 text-xs">Rappeler</Submit></form>
                <form action={ticketAction.bind(null, t.id, "servi")}><Submit className="px-2 py-1 text-xs">Servi</Submit></form>
                <form action={ticketAction.bind(null, t.id, "absent")}><Submit variant="ghost" className="px-2 py-1 text-xs">Absent</Submit></form>
              </div>
            ))}
          </Card>
        )}
      </div>
      <Table head={["Ticket", "Service", "Pris à", "Statut", "Guichet"]} empty="Aucun ticket aujourd'hui.">
        {list.map((t) => (
          <tr key={t.id} data-ticket={label(t)}>
            <Td className="text-lg font-bold">{label(t)}</Td>
            <Td>{t.preadmission ? <Link className="text-primary underline" href="/admissions/pre-admissions">Admission programmée</Link> : t.department?.name ?? "Accueil"}</Td>
            <Td>{timeFr(t.created_at)}</Td>
            <Td><Badge tone={t.status === "attente" ? "info" : t.status === "appele" ? "warn" : t.status === "servi" ? "ok" : "neutral"}>{t.status}</Badge></Td>
            <Td>{t.counter ?? "—"}</Td>
          </tr>
        ))}
      </Table>
    </>
  );
}
