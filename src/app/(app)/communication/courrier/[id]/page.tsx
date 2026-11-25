import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, Field, Input, LinkButton, Notice, PageHeader, Select, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr } from "@/lib/format";
import { COMM_TEAM, MAIL_CATEGORY, MAIL_CHANNEL, MAIL_INSTRUCTION, MAIL_OFFICE, MAIL_STATUS } from "@/lib/communication";
import { ApprovalTrail } from "@/components/approval-trail";
import { CommNav } from "../../nav";
import { Attachments } from "../../attachments";
import { closeMail, imputeMail, replyMail, saveMailDraft, sendMail, submitMail } from "../../actions";

export const metadata = { title: "Courrier" };
const OK: Record<string, string> = { enregistre: "Courrier enregistré : imputez-le à un service ou à une personne.", impute: "Courrier imputé : le destinataire est prévenu.", classe: "Courrier classé.",
  projet: "Projet de courrier enregistré.", en_validation: "Courrier soumis à la signature.", valide: "Courrier validé : il peut être expédié.", envoye: "Expédition enregistrée.", piece: "Pièce jointe ajoutée." };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await getStaff();
  const office = can(staff, MAIL_OFFICE);
  const { id } = await params; const sp = await searchParams;
  const supabase = await createClient();
  const { data: m } = await supabase.from("mail_items").select("*, department:departments(name), assignee:profiles!mail_items_assignee_id_fkey(full_name), registrar:profiles!mail_items_registered_by_fkey(full_name)").eq("id", id).maybeSingle();
  if (!m) notFound();
  const [{ data: log }, { data: replies }, { data: parent }, { data: deps }, { data: people }, { data: me }] = await Promise.all([
    supabase.from("mail_log").select("id, at, action, note, user:profiles(full_name)").eq("mail_id", id).order("at"),
    supabase.from("mail_items").select("id, number, status, subject").eq("in_reply_to", id),
    m.in_reply_to ? supabase.from("mail_items").select("id, number, subject").eq("id", m.in_reply_to).maybeSingle() : Promise.resolve({ data: null }),
    office ? supabase.from("departments").select("id, name").eq("active", true).order("name") : Promise.resolve({ data: [] }),
    office ? supabase.from("profiles").select("id, full_name").eq("active", true).order("full_name").limit(1000) : Promise.resolve({ data: [] }),
    supabase.from("profiles").select("department_id").eq("id", staff.id).maybeSingle(),
  ]);
  const incoming = m.direction === "entrant";
  const mineToTreat = incoming && ["impute", "en_traitement"].includes(m.status) && (m.assignee_id === staff.id || office || (!m.assignee_id && m.department_id && m.department_id === me?.department_id));
  const draft = !incoming && ["brouillon", "rejete"].includes(m.status);
  const p = parent as { id: string; number: string; subject: string } | null;
  return (
    <>
      <PageHeader title={m.subject} subtitle={`${incoming ? "Courrier arrivé" : "Courrier départ"} ${m.number} · ${incoming ? "de" : "à"} ${m.correspondent} · ${dateFr(m.mail_date)}`}
        actions={!incoming ? <LinkButton variant="secondary" href={`/communication/courrier/${id}/imprimer`}>Imprimer</LinkButton> : undefined} />
      <CommNav current="/communication/courrier" team={can(staff, COMM_TEAM)} />
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      {m.status === "rejete" && m.rejection_note && <Notice tone="danger">Refusé à la signature : {m.rejection_note}</Notice>}
      <div className="mb-4 flex flex-wrap items-center gap-2" data-mail-status={m.status}>
        <Badge tone={MAIL_STATUS[m.status].tone}>{MAIL_STATUS[m.status].label}</Badge>{m.urgent && <Badge tone="warn">Urgent</Badge>}{m.confidential && <Badge tone="danger">Confidentiel</Badge>}
        {p && <span className="text-sm">En réponse à <Link className="font-semibold text-primary" href={`/communication/courrier/${p.id}`}>{p.number}</Link></span>}
      </div>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-6">
          {draft ? (
            <Card title="Projet de courrier">
              <form action={saveMailDraft.bind(null, id)} className="flex flex-col gap-3" data-mail-draft>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Destinataire"><Input name="correspondent" defaultValue={m.correspondent} /></Field>
                  <Field label="Signataire" hint="Ex. Le Directeur"><Input name="signatory" defaultValue={m.signatory ?? ""} /></Field>
                </div>
                <Field label="Objet"><Input name="subject" defaultValue={m.subject} /></Field>
                <Textarea name="body" rows={16} defaultValue={m.body ?? ""} aria-label="Texte du courrier" />
                <div className="flex flex-wrap gap-2"><Submit variant="secondary">Enregistrer</Submit><Submit formAction={submitMail.bind(null, id)} data-submit-mail>Soumettre à la signature</Submit></div>
              </form>
            </Card>
          ) : (
            <Card title={incoming ? "Contenu" : "Texte du courrier"}>
              <dl className="mb-3 grid gap-2 text-sm sm:grid-cols-2">
                <div><dt className="text-muted">Catégorie</dt><dd>{MAIL_CATEGORY[m.category]}</dd></div>
                <div><dt className="text-muted">{incoming ? "Arrivé par" : "Expédié par"}</dt><dd>{MAIL_CHANNEL[m.channel]}</dd></div>
                {m.external_ref && <div><dt className="text-muted">Référence</dt><dd>{m.external_ref}</dd></div>}
                {m.correspondent_address && <div><dt className="text-muted">Adresse</dt><dd>{m.correspondent_address}</dd></div>}
              </dl>
              {incoming ? <p className="whitespace-pre-wrap text-sm">{m.summary ?? "Pas de résumé."}</p> : <div className="whitespace-pre-wrap rounded-[12px] bg-bg p-4 text-[15px] leading-relaxed" data-mail-body>{m.body}</div>}
            </Card>)}
          <Card title="Pièces jointes"><Attachments type="courrier" id={id} back={`/communication/courrier/${id}`} canAdd={office || mineToTreat || draft} /></Card>
          <Card title="Historique">
            <ol className="space-y-2 text-sm" data-mail-log>
              {((log ?? []) as unknown as { id: number; at: string; action: string; note: string | null; user: { full_name: string } | null }[]).map((l) => (
                <li key={l.id}><span className="text-muted">{dateTimeFr(l.at)}</span> · {l.action}{l.user ? ` · ${l.user.full_name}` : ""}{l.note ? <div className="text-xs italic text-muted">« {l.note} »</div> : null}</li>))}
            </ol>
          </Card>
        </div>
        <div className="flex flex-col gap-4">
          {incoming && (
            <Card title="Imputation">
              {m.status !== "enregistre" && (
                <dl className="mb-3 space-y-1 text-sm">
                  <div><dt className="inline text-muted">À : </dt><dd className="inline">{(m.assignee as { full_name: string } | null)?.full_name ?? ""}{(m.assignee && m.department) ? " · " : ""}{(m.department as { name: string } | null)?.name ?? ""}</dd></div>
                  {m.instruction && <div><dt className="inline text-muted">Consigne : </dt><dd className="inline">{MAIL_INSTRUCTION[m.instruction]}</dd></div>}
                  {m.due_date && <div><dt className="inline text-muted">Réponse attendue avant le : </dt><dd className="inline">{dateFr(m.due_date)}</dd></div>}
                  {m.imputation_note && <div className="italic">« {m.imputation_note} »</div>}
                </dl>)}
              {office && ["enregistre", "impute", "en_traitement"].includes(m.status) && (
                <form action={imputeMail.bind(null, id)} className="flex flex-col gap-2" data-impute-form>
                  <Field label="Service"><Select name="department_id" defaultValue={m.department_id ?? ""}><option value="">—</option>{(deps ?? []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select></Field>
                  <Field label="Personne"><Select name="assignee_id" defaultValue={m.assignee_id ?? ""}><option value="">—</option>{(people ?? []).map((u) => <option key={u.id} value={u.id}>{u.full_name}</option>)}</Select></Field>
                  <Field label="Consigne"><Select name="instruction" defaultValue={m.instruction ?? "attribution"}>{Object.entries(MAIL_INSTRUCTION).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
                  <Field label="Réponse avant le"><Input type="date" name="due_date" defaultValue={m.due_date ?? ""} /></Field>
                  <Field label="Annotation"><Input name="note" placeholder="Ex. Préparer les chiffres du trimestre" /></Field>
                  <Submit variant={m.status === "enregistre" ? "primary" : "secondary"}>{m.status === "enregistre" ? "Imputer" : "Réimputer"}</Submit>
                </form>)}
            </Card>)}
          {mineToTreat && (
            <Card title="Traiter">
              <div className="flex flex-col gap-2">
                <form action={replyMail.bind(null, id)}><Submit className="w-full" data-reply>Préparer la réponse</Submit></form>
                <form action={closeMail.bind(null, id)} className="flex gap-2"><Input name="note" placeholder="Motif du classement" aria-label="Motif" /><Submit variant="ghost">Classer</Submit></form>
              </div>
            </Card>)}
          {(replies ?? []).length > 0 && (
            <Card title="Réponses"><ul className="space-y-1 text-sm">{(replies ?? []).map((r) => <li key={r.id}><Link className="text-primary" href={`/communication/courrier/${r.id}`}>{r.number}</Link> <Badge tone={MAIL_STATUS[r.status].tone}>{MAIL_STATUS[r.status].label}</Badge></li>)}</ul></Card>)}
          {!incoming && !draft && <Card title="Signature"><ApprovalTrail type="courrier_sortant" id={id} />{m.signatory && <p className="mt-2 text-sm">Signataire : {m.signatory}</p>}</Card>}
          {!incoming && m.status === "valide" && office && (
            <Card title="Expédier">
              <form action={sendMail.bind(null, id)} className="flex flex-col gap-2" data-send-mail>
                <Field label="Par"><Select name="channel" defaultValue="poste">{Object.entries(MAIL_CHANNEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
                <Field label="Référence d'envoi" hint="N° de recommandé, accusé de dépôt…"><Input name="ref" /></Field>
                <Submit>Enregistrer l&apos;expédition</Submit>
              </form>
            </Card>)}
          <p className="text-xs text-muted">Enregistré par {(m.registrar as { full_name: string } | null)?.full_name ?? "—"} le {dateTimeFr(m.created_at)}.</p>
        </div>
      </div>
    </>
  );
}
