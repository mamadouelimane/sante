import Link from "next/link";
import { Badge, Card, Field, Input, LinkButton, Notice, PageHeader, Select, Table, Td, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr, todayISO } from "@/lib/format";
import { COMM_TEAM, MEETING_KIND, MEETING_STATUS, RESPONSE } from "@/lib/communication";
import { CommNav } from "../nav";
import { createMeeting } from "../actions";
import { setRetention } from "./meeting-actions";

export const metadata = { title: "Réunions" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await getStaff();
  const sp = await searchParams;
  const supabase = await createClient();
  const now = new Date(Date.now() - 3 * 3600e3).toISOString();
  const past = sp.vue === "passees";
  const nouvelle = sp.vue === "nouvelle";
  let q = supabase.from("meetings").select("id, title, kind, starts_at, location, status, minutes_published_at, organizer:profiles!meetings_organizer_id_fkey(full_name), participants:meeting_participants(user_id, response)");
  q = past ? q.lt("starts_at", now).order("starts_at", { ascending: false }) : q.gte("starts_at", now).order("starts_at");
  const [{ data }, { data: people }, { data: deps }] = await Promise.all([q.limit(100),
    nouvelle ? supabase.from("profiles").select("id, full_name").eq("active", true).neq("id", staff.id).order("full_name").limit(1000) : Promise.resolve({ data: [] }),
    nouvelle ? supabase.from("departments").select("id, name").eq("active", true).order("name") : Promise.resolve({ data: [] })]);
  const { data: clinic } = await supabase.from("clinics").select("recording_retention_days").eq("id", staff.clinic_id).maybeSingle();
  const retention = clinic?.recording_retention_days as number | undefined;
  const rows = (data ?? []) as unknown as { id: string; title: string; kind: string; starts_at: string; location: string | null; status: string; minutes_published_at: string | null; organizer: { full_name: string } | null; participants: { user_id: string; response: string }[] }[];
  const tabs: [string, string][] = [["", "À venir"], ["passees", "Passées"], ["nouvelle", "Convoquer une réunion"]];
  return (
    <>
      <PageHeader title="Réunions" subtitle="Convocations, ordre du jour, présences, comptes rendus et suivi des décisions" actions={!nouvelle ? <LinkButton href="?vue=nouvelle">+ Convoquer une réunion</LinkButton> : undefined} />
      <CommNav current="/communication/reunions" team={can(staff, COMM_TEAM)} />
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      {sp.ok === "conservation" && <Notice tone="ok">Durée de conservation enregistrée.</Notice>}
      <div className="mb-4 flex gap-4 text-sm">{tabs.map(([k, l]) => <Link key={k} href={k ? `?vue=${k}` : "?"} className={(sp.vue ?? "") === k ? "font-semibold text-primary" : "text-muted"}>{l}</Link>)}</div>
      {nouvelle ? (
        <form action={createMeeting} className="space-y-6" data-meeting-form>
          <Card>
            <div className="grid gap-4 sm:grid-cols-4">
              <Field label="Objet de la réunion" className="sm:col-span-2"><Input name="title" required placeholder="Ex. Comité de direction hebdomadaire" /></Field>
              <Field label="Type"><Select name="kind" defaultValue="service">{Object.entries(MEETING_KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
              <Field label="Service"><Select name="department_id"><option value="">—</option>{(deps ?? []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select></Field>
              <Field label="Date"><Input type="date" name="date" required defaultValue={todayISO()} /></Field>
              <Field label="Début"><Input type="time" name="start" required defaultValue="09:00" /></Field>
              <Field label="Fin"><Input type="time" name="end" defaultValue="10:00" /></Field>
              <Field label="Format"><Select name="mode" defaultValue="presentiel"><option value="presentiel">En salle</option><option value="visio">Visioconférence</option><option value="hybride">Salle et visioconférence</option></Select></Field>
              <Field label="Lieu"><Input name="location" placeholder="Salle du conseil" /></Field>
              <Field label="Autre lien de visioconférence" hint="Facultatif : une salle Gravity est créée pour chaque réunion" className="sm:col-span-2"><Input name="online_link" type="url" placeholder="https://" /></Field>
              <Field label="Participants extérieurs" className="sm:col-span-2"><Input name="external" placeholder="Ex. représentant du district sanitaire" /></Field>
              <Field label="Ordre du jour" className="sm:col-span-4"><Textarea name="agenda" rows={5} placeholder={"1. \n2. \n3. Divers"} /></Field>
            </div>
          </Card>
          <Card title="Convoquer">
            <div className="grid gap-4 sm:grid-cols-[2fr_1fr]">
              <Field label="Participants" hint="Ctrl ou Cmd pour en choisir plusieurs ; chacun reçoit une convocation"><select name="participants" multiple size={10} className="w-full rounded-[10px] border border-line-strong bg-surface p-2 text-sm" aria-label="Participants">{(people ?? []).map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}</select></Field>
              <Field label="Secrétaire de séance" hint="Rédige le compte rendu"><Select name="secretary"><option value="">— vous-même —</option>{(people ?? []).map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}</Select></Field>
            </div>
          </Card>
          <Submit data-create-meeting>Envoyer les convocations</Submit>
        </form>
      ) : (
        <Card>
          <Table head={["Date", "Réunion", "Lieu", "Organisateur", "Réponses", "État"]} empty={past ? "Aucune réunion passée." : "Aucune réunion à venir."}>
            {rows.map((m) => {
              const ok = m.participants.filter((p) => p.response === "accepte").length;
              const mine = m.participants.find((p) => p.user_id === staff.id);
              return (
                <tr key={m.id} data-meeting={m.title}>
                  <Td className="whitespace-nowrap text-sm">{dateTimeFr(m.starts_at)}</Td>
                  <Td><Link className="font-semibold text-primary" href={`/communication/reunions/${m.id}`}>{m.title}</Link><div className="text-xs text-muted">{MEETING_KIND[m.kind]}</div></Td>
                  <Td className="text-sm">{m.location ?? "—"}</Td>
                  <Td className="text-sm">{m.organizer?.full_name ?? "—"}</Td>
                  <Td className="text-sm">{ok} / {m.participants.length}{mine && <div><Badge tone={RESPONSE[mine.response].tone}>{RESPONSE[mine.response].label}</Badge></div>}</Td>
                  <Td><Badge tone={MEETING_STATUS[m.status].tone}>{MEETING_STATUS[m.status].label}</Badge>{m.minutes_published_at && <div className="text-xs text-ok">compte rendu diffusé</div>}</Td>
                </tr>);
            })}
          </Table>
        </Card>
      )}
      {!nouvelle && can(staff, ["admin"]) && (
        <Card title="Enregistrements des réunions" className="mt-6">
          <form action={setRetention} className="flex flex-wrap items-end gap-3" data-retention-form>
            <Field label="Durée de conservation (jours)" hint="Au-delà, les enregistrements sont effacés chaque nuit ; les procès-verbaux restent."><Input name="days" inputMode="numeric" defaultValue={String(retention ?? 365)} className="w-40" /></Field>
            <Submit variant="secondary">Enregistrer</Submit>
          </form>
        </Card>)}
    </>
  );
}
