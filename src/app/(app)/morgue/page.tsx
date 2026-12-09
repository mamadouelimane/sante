import Link from "next/link";
import { Badge, Card, Field, Input, Notice, PageHeader, Select, Stat, Table, Td, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr, fullName } from "@/lib/format";
import { addDrawer, receiveBody, releaseBody, saveMortuaryFees } from "../deces/actions";
import { morgueCheck } from "../hygiene/ipc-actions";

export const metadata = { title: "Morgue" };
const OK: Record<string, string> = { identite: "Identité du défunt vérifiée à deux.", recu: "Corps reçu à la morgue.", leve: "Levée de corps enregistrée.", casier: "Casier ajouté.", tarif: "Tarif enregistré." };
const DOCS = ["Certificat de décès", "Permis d'inhumer", "Autorisation de transport du corps", "Effets personnels"];
const fcfaFmt = (n: number) => `${n.toLocaleString("fr-FR")} FCFA`;

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const me = await requireRole(["admin", "medecin", "infirmier", "direction", "accueil", "technique"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: present }, { data: out }, { data: pending }] = await Promise.all([
    supabase.from("mortuary_stays").select("id, drawer, received_at, external_name, notes, infectious, identity_checked_by, patient:patients(first_name, last_name, file_number), death:death_certificates(id, number, status, medicolegal_obstacle)").is("released_at", null).order("drawer"),
    supabase.from("mortuary_stays").select("id, drawer, received_at, released_at, released_to, relationship, destination, external_name, fee, documents, patient:patients(first_name, last_name)").not("released_at", "is", null).order("released_at", { ascending: false }).limit(20),
    supabase.from("death_certificates").select("id, number, died_at, patient:patients(first_name, last_name, file_number), stays:mortuary_stays(id)").order("died_at", { ascending: false }).limit(50),
  ]);
  const [{ data: drawers }, { data: fees }] = await Promise.all([supabase.from("mortuary_drawers").select("id, code, active").order("code"), supabase.from("mortuary_settings").select("daily_fee, free_days").maybeSingle()]);
  const manage = can(me, ["admin", "direction"]);
  const occupied = new Map(((present ?? []) as unknown as { drawer: string; received_at: string; external_name: string | null; patient: { first_name: string; last_name: string } | null }[]).map((m) => [m.drawer, m]));
  const estimate = (since: string) => { if (fees?.daily_fee == null) return null; const d = Math.ceil((Date.now() - new Date(since).getTime()) / 86_400_000); return Math.max(0, d - (fees.free_days ?? 0)) * fees.daily_fee; };
  const { data: agents } = await supabase.from("profiles").select("id, full_name").eq("active", true).in("role", ["infirmier", "medecin", "accueil", "admin"]).order("full_name");
  type P = { infectious: string | null; identity_checked_by: string | null; id: string; drawer: string; received_at: string; external_name: string | null; notes: string | null; patient: { first_name: string; last_name: string; file_number: string } | null; death: { id: string; number: number; status: string; medicolegal_obstacle: boolean } | null };
  const waiting = ((pending ?? []) as unknown as { id: string; number: number; died_at: string; patient: { first_name: string; last_name: string; file_number: string } | null; stays: { id: string }[] }[]).filter((d) => !d.stays.length);
  const days = (s: string) => Math.max(0, Math.floor((Date.now() - new Date(s).getTime()) / 86_400_000));
  return (
    <>
      <PageHeader title="Morgue" subtitle="Casiers, réception des corps et levée" actions={<div className="flex gap-4"><Link className="text-sm text-primary" href="/deces">Décès</Link>{can(me, ["admin", "medecin"]) && <Link className="text-sm text-primary" href="/morgue/autopsies">Autopsies</Link>}</div>} />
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
              <Td className="font-bold">{can(me, ["admin","medecin"]) ? <Link className="text-primary underline" href={`/morgue/dossier?sejour=${m.id}`}>{m.drawer}</Link> : m.drawer}</Td>
              <Td>{m.patient ? fullName(m.patient) : m.external_name}{m.patient && <div className="text-xs text-muted">{m.patient.file_number}</div>}{!m.patient && <div className="text-xs text-muted">décès hors établissement</div>}</Td>
              <Td className="text-sm">{dateTimeFr(m.received_at)}<div className={`text-xs ${days(m.received_at) > 7 ? "font-semibold text-danger" : "text-muted"}`}>{days(m.received_at)} jour(s)</div></Td>
              <Td>{m.death ? <Link className="text-primary" href={`/deces/${m.death.id}`}>n° {m.death.number}</Link> : "—"}{m.death?.medicolegal_obstacle && <div><Badge tone="danger">Obstacle médico-légal</Badge>{can(me, ["admin","medecin"]) && <Link className="ml-2 text-primary underline" href={`/morgue/dossier?sejour=${m.id}`}>Consulter la levée d’obstacle</Link>}</div>}</Td>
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
                    <fieldset className="grid gap-1 text-xs" data-documents>{DOCS.map((d) => <label key={d} className="flex items-center gap-1"><input type="checkbox" name="documents" value={d} />{d} remis</label>)}</fieldset>
                    {estimate(m.received_at) !== null && <p className="text-xs" data-frais>Frais de séjour à ce jour : {fcfaFmt(estimate(m.received_at)!)}</p>}
                    <Textarea name="notes" placeholder="Observations" className="min-h-12" />
                    <Submit className="py-1">Remettre le corps</Submit>
                  </form>
                </details>
              </Td>
            </tr>
          ))}
        </Table>
      </Card>
      {(drawers ?? []).length > 0 && (
        <Card title={`Casiers (${occupied.size}/${(drawers ?? []).filter((d) => d.active).length} occupés)`} className="mt-6">
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-6 lg:grid-cols-8" data-casiers>{(drawers ?? []).map((d) => { const o = occupied.get(d.code);
            return <div key={d.id} className={`rounded-lg border p-2 text-center text-xs ${!d.active ? "border-line text-muted" : o ? "border-danger bg-danger/10" : "border-ok bg-ok/10"}`} data-casier={d.code}>
              <b className="block text-sm">{d.code}</b>{!d.active ? "hors service" : o ? <>{o.patient ? fullName(o.patient) : o.external_name}<span className="block">J{days(o.received_at)}</span></> : "libre"}</div>; })}</div>
        </Card>)}
      {manage && (
        <div className="mt-6 grid gap-4 lg:grid-cols-2">
          <Card title="Ajouter un casier"><form action={addDrawer} className="flex gap-2" data-form-casier><Input name="code" placeholder="Code (ex. C-05)" required /><Submit variant="secondary">Ajouter</Submit></form></Card>
          <Card title="Tarif du séjour (fixé par l'établissement)">
            <form action={saveMortuaryFees} className="grid grid-cols-2 gap-2" data-form-tarif>
              <Field label="Frais par jour (FCFA)"><Input name="daily_fee" type="number" defaultValue={fees?.daily_fee ?? ""} /></Field>
              <Field label="Jours gratuits"><Input name="free_days" type="number" defaultValue={fees?.free_days ?? ""} /></Field>
              <p className="col-span-2 text-xs text-muted">Sans tarif, aucun frais n&apos;est calculé.</p>
              <div className="col-span-2"><Submit variant="secondary">Enregistrer</Submit></div>
            </form>
          </Card>
        </div>)}
      <Card title="Réception d'un corps" className="mb-4">
        <form action={receiveBody} className="grid gap-3 sm:grid-cols-4">
          <Field label="Décès déclaré dans l'établissement" className="sm:col-span-2"><Select name="death_id" defaultValue=""><option value="">— Décès hors établissement —</option>{waiting.map((d) => <option key={d.id} value={d.id}>n° {d.number} · {fullName(d.patient)} · {dateTimeFr(d.died_at)}</option>)}</Select></Field>
          <Field label="ou identité (hors établissement)"><Input name="external_name" placeholder="Nom, prénom" /></Field>
          <Field label="Casier">{(drawers ?? []).length ? <Select name="drawer" required defaultValue="">{[<option key="" value="" disabled>Casier libre</option>, ...(drawers ?? []).filter((d) => d.active && !occupied.has(d.code)).map((d) => <option key={d.id} value={d.code}>{d.code}</option>)]}</Select> : <Input name="drawer" required placeholder="C-04" />}</Field>
          <Field label="Observations" className="sm:col-span-3"><Input name="notes" /></Field>
          <div className="flex items-end"><Submit>Recevoir</Submit></div>
        </form>
      </Card>
      <Card title="Dernières levées de corps">
        <Table head={["Casier", "Défunt", "Durée", "Remis à", "Destination", "Documents et frais"]} empty="—">
          {((out ?? []) as unknown as { id: string; drawer: string; received_at: string; released_at: string; released_to: string; relationship: string | null; destination: string | null; external_name: string | null; fee: number | null; documents: string[]; patient: { first_name: string; last_name: string } | null }[]).map((m) => (
            <tr key={m.id} data-levee={m.id}><Td>{m.drawer}</Td><Td>{m.patient ? fullName(m.patient) : m.external_name}</Td><Td className="text-sm">{Math.max(0, Math.round((new Date(m.released_at).getTime() - new Date(m.received_at).getTime()) / 86_400_000))} j</Td>
              <Td className="text-sm">{m.released_to}{m.relationship ? ` (${m.relationship})` : ""}<div className="text-xs text-muted">{dateTimeFr(m.released_at)}</div></Td><Td className="text-sm">{m.destination ?? "—"}</Td><Td className="text-xs">{m.documents.join(", ") || "—"}{m.fee != null && <div className="font-semibold">{fcfaFmt(m.fee)}</div>}</Td></tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
