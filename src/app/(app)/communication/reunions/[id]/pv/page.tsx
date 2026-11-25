import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, Field, Input, LinkButton, Notice, PageHeader, Select, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr } from "@/lib/format";
import { COMM_TEAM } from "@/lib/communication";
import { aiOn as aiEnabled, getAi } from "@/lib/ai-settings";
import { CommNav } from "../../../nav";
import { addItem, aiDraftPv, removeItem, reopenPv, saveItem, savePv, signPv, submitPv } from "../../meeting-actions";

export const metadata = { title: "Procès-verbal" };
const OK: Record<string, string> = { enregistre: "En-tête enregistré.", point: "Point enregistré.", soumis: "Procès-verbal figé et transmis pour signature au président et au secrétaire de séance.",
  signature: "Signature enregistrée.", signe: "Procès-verbal signé par le président et le secrétaire : il est diffusé aux participants.", rouvert: "Procès-verbal rouvert en rédaction.", ia: "Projet rédigé à partir de l'enregistrement : relisez et corrigez chaque point." };
const KIND: Record<string, string> = { information: "Information", decision: "Décision", recommandation: "Recommandation", vote: "Vote" };
type Item = { id: string; position: number; title: string; discussion: string | null; decision: string | null; decision_kind: string; votes_for: number | null; votes_against: number | null; votes_abstain: number | null };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await getStaff();
  const { id } = await params; const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: m }, { data: pv }] = await Promise.all([
    supabase.from("meetings").select("id, title, starts_at, location, status").eq("id", id).maybeSingle(),
    supabase.from("meeting_pv").select("*, president:profiles!meeting_pv_president_id_fkey(full_name), secretary:profiles!meeting_pv_secretary_id_fkey(full_name)").eq("meeting_id", id).maybeSingle(),
  ]);
  if (!m || !pv) notFound();
  const [{ data: items }, { data: parts }, { data: editor }, { data: recs }, { data: valid }, ai] = await Promise.all([
    supabase.from("meeting_pv_items").select("*").eq("pv_id", pv.id).order("position").order("id"),
    supabase.from("meeting_participants").select("user_id, response, present, profile:profiles(full_name)").eq("meeting_id", id),
    supabase.rpc("meeting_can_edit", { p_meeting: id }),
    supabase.from("meeting_recordings").select("id, started_at, size, kind").eq("meeting_id", id).eq("status", "termine").eq("kind", "audio").order("started_at"),
    pv.content_hash ? supabase.rpc("pv_verify", { p_pv: pv.id }) : Promise.resolve({ data: null }),
    getAi(supabase),
  ]);
  const ps = (parts ?? []) as unknown as { user_id: string; response: string; present: boolean | null; profile: { full_name: string } | null }[];
  const present = ps.filter((p) => p.present).length;
  const draft = pv.status === "brouillon" && !!editor;
  const list = (items ?? []) as Item[];
  const missingPresence = ps.some((p) => p.present === null);
  const aiOn = aiEnabled(ai, "reunion");
  const pres = pv.president as { full_name: string } | null, sec = pv.secretary as { full_name: string } | null;
  return (
    <>
      <PageHeader title={`Procès-verbal${pv.number ? ` n° ${pv.number}` : ""}`} subtitle={`${pv.instance} · séance du ${dateFr(m.starts_at)}${m.location ? ` · ${m.location}` : ""}`}
        actions={<div className="flex gap-2"><LinkButton variant="secondary" href={`/communication/reunions/${id}`}>← Réunion</LinkButton><LinkButton variant="secondary" href={`/communication/reunions/${id}/pv/imprimer`}>Imprimer</LinkButton></div>} />
      <CommNav current="/communication/reunions" team={can(staff, COMM_TEAM)} />
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="mb-4 flex flex-wrap items-center gap-2" data-pv-status={pv.status}>
        <Badge tone={pv.status === "signe" ? "ok" : pv.status === "a_signer" ? "warn" : "neutral"}>{pv.status === "signe" ? "Signé" : pv.status === "a_signer" ? "À signer" : "En rédaction"}</Badge>
        {valid !== null && (valid ? <Badge tone="ok">Contenu intègre</Badge> : <Badge tone="danger">Contenu modifié après signature</Badge>)}
        {pv.content_hash && <span className="font-mono text-xs text-muted" title="Empreinte SHA-256 du contenu signé">{pv.content_hash.slice(0, 16)}…</span>}
      </div>
      {draft && missingPresence && <Notice tone="warn">Relevez les présences dans le compte rendu de la réunion avant de soumettre le procès-verbal.</Notice>}
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-6">
          <Card title="Séance">
            {draft ? (
              <form action={savePv.bind(null, id, pv.id)} className="grid gap-3 sm:grid-cols-2" data-pv-header>
                <Field label="Instance" className="sm:col-span-2"><Input name="instance" defaultValue={pv.instance} /></Field>
                <Field label="Ouverture"><Input type="time" name="opened_at" defaultValue={pv.opened_at?.slice(0, 5) ?? ""} /></Field>
                <Field label="Clôture"><Input type="time" name="closed_at" defaultValue={pv.closed_at?.slice(0, 5) ?? ""} /></Field>
                <Field label="Président de séance"><Select name="president_id" defaultValue={pv.president_id ?? ""}><option value="">—</option>{ps.map((p) => <option key={p.user_id} value={p.user_id}>{p.profile?.full_name}</option>)}</Select></Field>
                <Field label="Secrétaire de séance"><Select name="secretary_id" defaultValue={pv.secretary_id ?? ""}><option value="">—</option>{ps.map((p) => <option key={p.user_id} value={p.user_id}>{p.profile?.full_name}</option>)}</Select></Field>
                <Field label="Quorum requis (membres présents)" hint="Vide si l'instance n'a pas de quorum"><Input name="quorum_required" inputMode="numeric" defaultValue={pv.quorum_required ?? ""} /></Field>
                <div />
                <Field label="Ouverture de la séance" className="sm:col-span-2"><Textarea name="preamble" rows={2} defaultValue={pv.preamble ?? ""} /></Field>
                <Field label="Clôture de la séance" className="sm:col-span-2"><Textarea name="conclusion" rows={2} defaultValue={pv.conclusion ?? ""} placeholder="L'ordre du jour étant épuisé, le président lève la séance à …" /></Field>
                <div><Submit variant="secondary">Enregistrer</Submit></div>
              </form>
            ) : (
              <dl className="grid gap-2 text-sm sm:grid-cols-2">
                <div><dt className="text-muted">Président</dt><dd>{pres?.full_name ?? "—"}</dd></div><div><dt className="text-muted">Secrétaire</dt><dd>{sec?.full_name ?? "—"}</dd></div>
                <div><dt className="text-muted">Horaires</dt><dd>{pv.opened_at?.slice(0, 5) ?? "—"} – {pv.closed_at?.slice(0, 5) ?? "—"}</dd></div>
                <div><dt className="text-muted">Quorum</dt><dd>{pv.quorum_required !== null ? `${present} présent(s) pour ${pv.quorum_required} requis` : "Sans objet"}</dd></div>
                {pv.preamble && <p className="sm:col-span-2">{pv.preamble}</p>}
              </dl>)}
          </Card>
          <Card title="Délibérations">
            <ol className="flex flex-col gap-4" data-pv-items>
              {list.map((i) => draft ? (
                <li key={i.id} className="rounded-[12px] border border-line p-3">
                  <form action={saveItem.bind(null, id, i.id)} className="grid gap-2 sm:grid-cols-4" data-pv-item={i.position}>
                    <Field label={`Point ${i.position}`} className="sm:col-span-3"><Input name="title" defaultValue={i.title} /></Field>
                    <Field label="Nature"><Select name="decision_kind" defaultValue={i.decision_kind}>{Object.entries(KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
                    <Field label="Délibération (synthèse des échanges)" className="sm:col-span-4"><Textarea name="discussion" rows={3} defaultValue={i.discussion ?? ""} /></Field>
                    <Field label="Décision ou recommandation" className="sm:col-span-4"><Textarea name="decision" rows={2} defaultValue={i.decision ?? ""} /></Field>
                    <Field label="Pour"><Input name="votes_for" inputMode="numeric" defaultValue={i.votes_for ?? ""} /></Field>
                    <Field label="Contre"><Input name="votes_against" inputMode="numeric" defaultValue={i.votes_against ?? ""} /></Field>
                    <Field label="Abstentions"><Input name="votes_abstain" inputMode="numeric" defaultValue={i.votes_abstain ?? ""} /></Field>
                    <div className="flex items-end gap-2"><Submit variant="secondary">Enregistrer</Submit><Submit variant="ghost" formAction={removeItem.bind(null, id, i.id)}>Retirer</Submit></div>
                  </form>
                </li>
              ) : (
                <li key={i.id} className="text-sm">
                  <div className="font-semibold">{i.position}. {i.title} <span className="font-normal text-muted">· {KIND[i.decision_kind]}</span></div>
                  {i.discussion && <p className="mt-1 whitespace-pre-wrap">{i.discussion}</p>}
                  {i.decision && <p className="mt-1 whitespace-pre-wrap"><span className="font-semibold">{i.decision_kind === "recommandation" ? "Recommandation" : "Décision"} : </span>{i.decision}</p>}
                  {i.decision_kind === "vote" && <p className="mt-1 text-muted">Vote : {i.votes_for ?? 0} pour, {i.votes_against ?? 0} contre, {i.votes_abstain ?? 0} abstention(s)</p>}
                </li>))}
            </ol>
            {draft && (
              <form action={addItem.bind(null, id, pv.id)} className="mt-4 flex gap-2" data-pv-add>
                <Input name="title" required placeholder="Point supplémentaire (divers…)" aria-label="Point supplémentaire" />
                <Submit variant="secondary">Ajouter</Submit>
              </form>)}
          </Card>
        </div>
        <div className="flex flex-col gap-4">
          <Card title="Signatures">
            <ul className="space-y-2 text-sm" data-pv-signatures>
              <li>Président : {pres?.full_name ?? "—"} {pv.president_signed_at ? <Badge tone="ok">Signé le {dateTimeFr(pv.president_signed_at)}</Badge> : <Badge tone="neutral">En attente</Badge>}</li>
              <li>Secrétaire : {sec?.full_name ?? "—"} {pv.secretary_signed_at ? <Badge tone="ok">Signé le {dateTimeFr(pv.secretary_signed_at)}</Badge> : <Badge tone="neutral">En attente</Badge>}</li>
            </ul>
            <div className="mt-3 flex flex-col gap-2">
              {draft && <form action={submitPv.bind(null, id, pv.id)}><Submit className="w-full" data-submit-pv>Figer et soumettre à signature</Submit></form>}
              {pv.status === "a_signer" && ((staff.id === pv.president_id && !pv.president_signed_at) || (staff.id === pv.secretary_id && !pv.secretary_signed_at)) &&
                <form action={signPv.bind(null, id, pv.id)}><Submit className="w-full" data-sign-pv>Signer le procès-verbal</Submit></form>}
              {pv.status === "a_signer" && editor && <form action={reopenPv.bind(null, id, pv.id)}><Submit variant="ghost" className="w-full">Rouvrir pour correction</Submit></form>}
            </div>
            <p className="mt-3 text-xs text-muted">À la soumission, le contenu (présences, délibérations, décisions, votes) est figé par une empreinte SHA-256 ; toute modification ultérieure invalide la signature.</p>
          </Card>
          <Card title={`Présences (${present} / ${ps.length})`}>
            <ul className="space-y-1 text-sm">{ps.map((p) => <li key={p.user_id} className="flex justify-between gap-2"><span>{p.profile?.full_name}</span><span className="text-muted">{p.present === null ? "non relevé" : p.present ? "présent(e)" : p.response === "decline" ? "excusé(e)" : "absent(e)"}</span></li>)}</ul>
            <Link className="mt-2 inline-block text-xs text-primary" href={`/communication/reunions/${id}`}>Relever les présences dans la réunion</Link>
          </Card>
          {draft && (
            <Card title="Rédaction assistée">
              {!aiOn ? <p className="text-sm text-muted">L&apos;administrateur peut activer la proposition automatique à partir des enregistrements (Paramètres → Intelligence artificielle).</p>
                : (recs ?? []).length === 0 ? <p className="text-sm text-muted">Enregistrez la réunion (son) pour obtenir une proposition de délibérations.</p> : (
                <form action={aiDraftPv.bind(null, id, pv.id)} className="flex flex-col gap-2" data-ai-pv>
                  <Select name="recording_id">{((recs ?? []) as { id: string; started_at: string; size: number }[]).map((r) => <option key={r.id} value={r.id}>Enregistrement du {dateTimeFr(r.started_at)} · {(r.size / 1048576).toFixed(1)} Mo</option>)}</Select>
                  <Submit variant="secondary" pendingText="Écoute de l'enregistrement…">Proposer les délibérations</Submit>
                  <p className="text-xs text-muted">Seuls les champs vides sont complétés ; le secrétaire relit tout avant de soumettre.</p>
                </form>)}
            </Card>)}
        </div>
      </div>
    </>
  );
}
