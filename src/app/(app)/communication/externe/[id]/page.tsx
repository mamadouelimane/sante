import { notFound } from "next/navigation";
import { Badge, Card, Field, Input, Notice, PageHeader, Select, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr } from "@/lib/format";
import { COMM_TEAM, EXT_CHANNEL, EXT_STATUS } from "@/lib/communication";
import { ApprovalTrail } from "@/components/approval-trail";
import { CommNav } from "../../nav";
import { Attachments } from "../../attachments";
import { publishExt, saveExt, submitExt } from "../../actions";

export const metadata = { title: "Publication" };
const OK: Record<string, string> = { creee: "Publication créée.", enregistree: "Enregistré.", en_validation: "Soumise à validation.", valide: "Validée : elle peut être publiée.", publiee: "Publication enregistrée.", piece: "Visuel ajouté." };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  await requireRole(COMM_TEAM);
  const { id } = await params; const sp = await searchParams;
  const { data: e } = await (await createClient()).from("ext_comms").select("*").eq("id", id).maybeSingle();
  if (!e) notFound();
  const edit = ["redaction", "rejete"].includes(e.status);
  return (
    <>
      <PageHeader title={e.title} subtitle={`${EXT_CHANNEL[e.channel]}${e.planned_on ? ` · prévue le ${dateFr(e.planned_on)}` : ""}${e.target ? ` · ${e.target}` : ""}`} />
      <CommNav current="/communication/externe" team />
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      {e.status === "rejete" && e.rejection_note && <Notice tone="danger">Motif du refus : {e.rejection_note}</Notice>}
      <div className="mb-4" data-ext-status={e.status}><Badge tone={EXT_STATUS[e.status].tone}>{EXT_STATUS[e.status].label}</Badge></div>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        {edit ? (
          <Card>
            <form action={saveExt.bind(null, id)} className="grid gap-3 sm:grid-cols-3" data-ext-edit>
              <Field label="Titre" className="sm:col-span-3"><Input name="title" defaultValue={e.title} required /></Field>
              <Field label="Canal"><Select name="channel" defaultValue={e.channel}>{Object.entries(EXT_CHANNEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
              <Field label="Prévue le"><Input type="date" name="planned_on" defaultValue={e.planned_on ?? ""} /></Field>
              <Field label="Public visé"><Input name="target" defaultValue={e.target ?? ""} /></Field>
              <Field label="Texte" className="sm:col-span-3"><Textarea name="body" rows={12} defaultValue={e.body} /></Field>
              <div className="flex gap-2 sm:col-span-3"><Submit variant="secondary">Enregistrer</Submit><Submit formAction={submitExt.bind(null, id)} data-submit-ext>Soumettre à validation</Submit></div>
            </form>
          </Card>
        ) : <Card><div className="whitespace-pre-wrap text-[15px] leading-relaxed" data-ext-body>{e.body}</div></Card>}
        <div className="flex flex-col gap-4">
          {e.status !== "redaction" && <Card title="Validation"><ApprovalTrail type="communication_externe" id={id} /></Card>}
          {e.status === "valide" && (
            <Card title="Publier">
              <form action={publishExt.bind(null, id)} className="flex flex-col gap-2" data-publish-ext>
                <Field label="Lien de la publication"><Input name="link" type="url" placeholder="https://" /></Field>
                <Field label="Personnes touchées (estimation)"><Input name="reach" inputMode="numeric" /></Field>
                <Submit>Marquer comme publiée</Submit>
              </form>
            </Card>)}
          {e.status === "publie" && <Card title="Publiée"><p className="text-sm">Le {dateFr(e.published_at)}{e.reach ? ` · ${e.reach.toLocaleString("fr-FR")} personnes touchées` : ""}</p>{e.link && <a className="text-sm text-primary underline" href={e.link} target="_blank" rel="noreferrer">Voir la publication</a>}</Card>}
          <Card title="Visuels et pièces"><Attachments type="externe" id={id} back={`/communication/externe/${id}`} canAdd /></Card>
        </div>
      </div>
    </>
  );
}
