import { Badge, Button, Card, Field, Input, Notice, PageHeader, Select, Stat } from "@/components/ui";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { fullName, timeFr } from "@/lib/format";
import { advanceTransport, confirmTransportReceipt, cancelTransport, requestTransport } from "./actions";

export const metadata = { title: "Brancardage" };
export const dynamic = "force-dynamic";
const MODE: Record<string, string> = { lit: "Lit", brancard: "Brancard", fauteuil: "Fauteuil", a_pied: "À pied accompagné" };
const PRIO: Record<string, [string, "danger" | "neutral" | "info"]> = { urgente: ["Urgent", "danger"], normale: ["Normal", "neutral"], programmee: ["Programmé", "info"] };
const OK: Record<string, string> = { demande: "Demande de transport envoyée.", prise_en_charge: "Transport pris en charge.", arrivee: "Arrivée enregistrée.", annulee: "Transport annulé.", reception: "Réception confirmée." };
type R = { id: string; from_location: string; to_location: string; mode: string; priority: string; scheduled_for: string | null; isolation: boolean; oxygen: boolean; notes: string | null; status: string; requested_at: string; taken_at: string | null; arrived_at: string | null;
  patient: { first_name: string; last_name: string; file_number: string } | null; porter: { full_name: string } | null };
const min = (a: string, b: string | null) => Math.round(((b ? Date.parse(b) : Date.now()) - Date.parse(a)) / 60000);

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "medecin", "infirmier", "accueil", "imagerie", "labo", "technique", "direction"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const today = new Date(); today.setUTCHours(0, 0, 0, 0);
  const { data } = await supabase.from("porter_requests").select("id, from_location, to_location, mode, priority, scheduled_for, isolation, oxygen, notes, status, requested_at, taken_at, arrived_at, patient:patients(first_name, last_name, file_number), porter:profiles!porter_requests_porter_id_fkey(full_name)")
    .or(`status.in.(demande,prise_en_charge),requested_at.gte.${new Date(Date.now() - 7 * 864e5).toISOString()}`).order("requested_at", { ascending: false }).limit(500);
  const rs = (data ?? []) as unknown as R[];
  const rank = (r: R) => (r.priority === "urgente" ? 0 : r.priority === "normale" ? 1 : 2);
  const waiting = rs.filter((r) => r.status === "demande").sort((a, b) => rank(a) - rank(b) || (a.scheduled_for ?? a.requested_at).localeCompare(b.scheduled_for ?? b.requested_at));
  const moving = rs.filter((r) => r.status === "prise_en_charge");
  const done7 = rs.filter((r) => r.status === "arrivee" && r.taken_at && r.arrived_at);
  const { data: receipts, error: receiptError } = done7.length
    ? await supabase.from("porter_receipts").select("request_id, received_at").in("request_id", done7.map((row) => row.id))
    : { data: [], error: null };
  const received = new Map((receipts ?? []).map((row) => [row.request_id, row.received_at]));
  const doneToday = done7.filter((r) => Date.parse(r.arrived_at!) >= today.getTime());
  const avg = (l: number[]) => (l.length ? Math.round(l.reduce((s, x) => s + x, 0) / l.length) : null);
  const card = (r: R) => (
    <li key={r.id} className="rounded-lg border border-line bg-surface p-3 text-sm" data-transport={r.patient?.file_number}>
      <div className="flex items-center justify-between gap-2"><b>{r.patient ? fullName(r.patient) : "—"}</b><Badge tone={PRIO[r.priority][1]}>{PRIO[r.priority][0]}{r.scheduled_for ? ` ${timeFr(r.scheduled_for)}` : ""}</Badge></div>
      <div>{r.from_location} → <b>{r.to_location}</b></div>
      <div className="text-xs text-muted">{MODE[r.mode]}{r.isolation ? " · isolement" : ""}{r.oxygen ? " · oxygène" : ""}{r.notes ? ` · ${r.notes}` : ""} · demandé à {timeFr(r.requested_at)} ({min(r.requested_at, r.taken_at)} min){r.porter ? ` · ${r.porter.full_name}` : ""}</div>
      <div className="mt-2 flex flex-wrap gap-2">
        {r.status === "demande" && <form action={advanceTransport.bind(null, r.id, "prise_en_charge")}><Button className="px-3 py-1">Je prends en charge</Button></form>}
        {r.status === "prise_en_charge" && <form action={advanceTransport.bind(null, r.id, "arrivee")}><Button className="px-3 py-1">Arrivé à destination</Button></form>}
        <form action={cancelTransport.bind(null, r.id)} className="flex gap-1"><Input name="cancel_reason" placeholder="Motif" className="w-32 py-1" aria-label="Motif d'annulation" /><Button variant="ghost" className="px-2 py-1">Annuler</Button></form>
      </div>
    </li>);
  return (
    <>
      <PageHeader title="Brancardage" subtitle="Transport des patients entre les services : demandes, prise en charge, arrivée et délais" />
      {sp.ok && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <div className="mb-6 grid gap-4 sm:grid-cols-4" data-brancardage-stats>
        <Stat label="En attente" value={String(waiting.length)} hint={waiting.filter((r) => r.priority === "urgente").length ? `${waiting.filter((r) => r.priority === "urgente").length} urgent(s)` : undefined} />
        <Stat label="En cours" value={String(moving.length)} /><Stat label="Arrivés aujourd'hui" value={String(doneToday.length)} />
        <Stat label="Délais moyens (7 jours)" value={done7.length ? `${avg(done7.map((r) => min(r.requested_at, r.taken_at)))} min d'attente` : "—"} hint={done7.length ? `${avg(done7.map((r) => min(r.taken_at!, r.arrived_at)))} min de transport` : undefined} />
      </div>
      <div className="grid gap-6 xl:grid-cols-3">
        <Card title={`En attente (${waiting.length})`}><ul className="space-y-2" data-colonne="attente">{waiting.map(card)}</ul></Card>
        <Card title={`En cours (${moving.length})`}><ul className="space-y-2" data-colonne="en-cours">{moving.map(card)}</ul></Card>
        <Card title="Demander un transport">
          <form action={requestTransport} className="flex flex-col gap-2" data-form-transport>
            <Field label="N° de dossier du patient"><Input name="file_number" required /></Field>
            <Field label="Départ"><Input name="from_location" required placeholder="Médecine interne, chambre 12" /></Field>
            <Field label="Destination"><Input name="to_location" required placeholder="Imagerie" /></Field>
            <Field label="Mode"><Select name="mode" defaultValue="fauteuil">{Object.entries(MODE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            <Field label="Priorité"><Select name="priority" defaultValue="normale"><option value="urgente">Urgent</option><option value="normale">Dès que possible</option><option value="programmee">Programmé</option></Select></Field>
            <Field label="Heure (transport programmé)"><Input name="scheduled_for" type="datetime-local" /></Field>
            <div className="flex gap-4 text-sm"><label className="flex items-center gap-1"><input type="checkbox" name="isolation" /> Patient en isolement</label><label className="flex items-center gap-1"><input type="checkbox" name="oxygen" /> Sous oxygène</label></div>
            <Field label="Remarque"><Input name="notes" /></Field>
            <Button>Envoyer la demande</Button>
          </form>
        </Card>
      </div>
      <Card title="Remise au service destinataire (7 jours)" className="mt-6">
        {receiptError ? <Notice tone="danger">Impossible de charger les confirmations.</Notice> :
          <ul className="divide-y divide-line text-sm">{done7.map((row) => <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <span>{row.patient ? fullName(row.patient) : "Patient"} · {row.to_location}</span>
            {received.has(row.id) ? <Badge tone="ok">Réception confirmée</Badge> : (
              can(staff, ["admin","medecin","infirmier","imagerie","labo"])
                ? <form action={confirmTransportReceipt.bind(null, row.id)}><Button variant="secondary">Confirmer la réception</Button></form>
                : <Badge tone="warn">En attente de confirmation</Badge>
            )}
          </li>)}</ul>}
      </Card>
    </>
  );
}
