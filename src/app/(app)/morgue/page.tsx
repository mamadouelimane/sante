import Link from "next/link";
import { Badge, Card, Field, Input, Notice, PageHeader, Select, Stat, Table, Td, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr, fullName } from "@/lib/format";
import { receiveBody, releaseBody } from "../deces/actions";
import { morgueCheck } from "../hygiene/ipc-actions";

export const metadata = { title: "Morgue" };
const OK: Record<string, string> = { identite: "Identité du défunt vérifiée à deux.", recu: "Corps reçu à la morgue.", leve: "Levée de corps enregistrée." };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "medecin", "infirmier", "direction", "accueil", "technique"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: present }, { data: out }, { data: pending }] = await Promise.all([
    supabase.from("mortuary_stays").select("id, drawer, received_at, external_name, notes, infectious, identity_checked_by, patient:patients(first_name, last_name, file_number), death:death_certificates(id, number, status, medicolegal_obstacle)").is("released_at", null).order("drawer"),
    supabase.from("mortuary_stays").select("id, drawer, received_at, released_at, released_to, relationship, destination, external_name, patient:patients(first_name, last_name)").not("released_at", "is", null).order("released_at", { ascending: false }).limit(20),
    supabase.from("death_certificates").select("id, number, died_at, patient:patients(first_name, last_name, file_number), stays:mortuary_stays(id)").order("died_at", { ascending: false }).limit(50),
  ]);
  const { data: agents } = await supabase.from("profiles").select("id, full_name").eq("active", true).in("role", ["infirmier", "medecin", "accueil", "admin"]).order("full_name");
  type P = { infectious: string | null; identity_checked_by: string | null; id: string; drawer: string; received_at: string; external_name: string | null; notes: string | null; patient: { first_name: string; last_name: string; file_number: string } | null; death: { id: string; number: number; status: string; medicolegal_obstacle: boolean } | null };
  const waiting = ((pending ?? []) as unknown as { id: string; number: number; died_at: string; patient: { first_name: string; last_name: string; file_number: string } | null; stays: { id: string }[] }[]).filter((d) => !d.stays.length);
  const days = (s: string) => Math.max(0, Math.floor((Date.now() - new Date(s).getTime()) / 86_400_000));
  return (
    <>
      <PageHeader title="Morgue" subtitle="Casiers, réception des corps et levée" actions={<Link className="text-sm text-primary" href="/deces">Décès</Link>} />
      {sp.ok && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3">
        <Stat label="Corps présents" value={<span data-presents={(present ?? []).length}>{(present ?? []).length}</span>} />
        <Stat label="Décès sans passage à la morgue" value={waiting.length} />
      </div>
      <Card title="Corps présents" className="mb-4">
        <Table head={["Casier", "Défunt", "Reçu le", "Certificat", "Levée de corps"]} empty="Aucun corps en conservation.">
          {((present ?? []) as unknown as P[]).map((m) => (
            <tr key={m.id} data-casier={m.drawer}>
              <Td className="font-bold">{m.drawer}</Td>
              <Td>{m.patient ? fullName(m.patient) : m.external_name}{m.patient && <div className="text-xs text-muted">{m.patient.file_number}</div>}{!m.patient && <div className="text-xs text-muted">décès hors établissement</div>}</Td>
              <Td className="text-sm">{dateTimeFr(m.received_at)}<div className={`text-xs ${days(m.received_at) > 7 ? "font-semibold text-danger" : "text-muted"}`}>{days(m.received_at)} jour(s)</div></Td>
              <Td>{m.death ? <Link className="text-primary" href={`/deces/${m.death.id}`}>n° {m.death.number}</Link> : "—"}{m.death?.medicolegal_obstacle && <div><Badge tone="danger">Obstacle médico-légal</Badge></div>}</Td>
              <Td>
                {!m.identity_checked_by ? (
                  <form action={morgueCheck.bind(null, m.id)} className="mb-2 flex w-72 flex-col gap-1" data-identity-form>
                    <span className="text-xs font-semibold text-danger">Contrôle d&apos;identité à deux requis avant la restitution</span>
                    <Select name="checker" defaultValue=""><option value="">Second agent…</option>{(agents ?? []).map((a) => <option key={a.id} value={a.id}>{a.full_name}</option>)}</Select>
                    <Input name="infectious" placeholder="Risque infectieux (Ebola, tuberculose…) ou vide" />
                    <Submit variant="secondary" className="py-1">Identité vérifiée à deux</Submit>
                  </form>
                ) : <p className="mb-1 text-xs text-ok" data-identity-ok>Identité vérifiée à deux{m.infectious ? ` · risque infectieux : ${m.infectious}` : ""}</p>}
                {m.infectious && <Badge tone="danger">Précautions : {m.infectious}</Badge>}
                <details>
                  <summary className="cursor-pointer text-sm text-primary">Enregistrer la levée</summary>
                  <form action={releaseBody.bind(null, m.id)} className="mt-2 flex w-72 flex-col gap-2">
                    <Input name="released_to" required placeholder="Nom de la personne qui reçoit le corps" />
                    <Input name="relationship" placeholder="Lien de parenté" />
                    <Input name="id_document" required placeholder="Pièce d'identité (n° CNI…)" />
                    <Input name="destination" placeholder="Lieu d'inhumation / transport" />
                    <Textarea name="notes" placeholder={m.death?.medicolegal_obstacle ? "Référence de l'autorisation du procureur (obligatoire)" : "Observations"} className="min-h-12" />
                    <Submit className="py-1">Remettre le corps</Submit>
                  </form>
                </details>
              </Td>
            </tr>
          ))}
        </Table>
      </Card>
      <Card title="Réception d'un corps" className="mb-4">
        <form action={receiveBody} className="grid gap-3 sm:grid-cols-4">
          <Field label="Décès déclaré dans l'établissement" className="sm:col-span-2"><Select name="death_id" defaultValue=""><option value="">— Décès hors établissement —</option>{waiting.map((d) => <option key={d.id} value={d.id}>n° {d.number} · {fullName(d.patient)} · {dateTimeFr(d.died_at)}</option>)}</Select></Field>
          <Field label="ou identité (hors établissement)"><Input name="external_name" placeholder="Nom, prénom" /></Field>
          <Field label="Casier"><Input name="drawer" required placeholder="C-04" /></Field>
          <Field label="Observations" className="sm:col-span-3"><Input name="notes" /></Field>
          <div className="flex items-end"><Submit>Recevoir</Submit></div>
        </form>
      </Card>
      <Card title="Dernières levées de corps">
        <Table head={["Casier", "Défunt", "Durée", "Remis à", "Destination"]} empty="—">
          {((out ?? []) as unknown as { id: string; drawer: string; received_at: string; released_at: string; released_to: string; relationship: string | null; destination: string | null; external_name: string | null; patient: { first_name: string; last_name: string } | null }[]).map((m) => (
            <tr key={m.id}><Td>{m.drawer}</Td><Td>{m.patient ? fullName(m.patient) : m.external_name}</Td><Td className="text-sm">{Math.max(0, Math.round((new Date(m.released_at).getTime() - new Date(m.received_at).getTime()) / 86_400_000))} j</Td>
              <Td className="text-sm">{m.released_to}{m.relationship ? ` (${m.relationship})` : ""}<div className="text-xs text-muted">{dateTimeFr(m.released_at)}</div></Td><Td className="text-sm">{m.destination ?? "—"}</Td></tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
