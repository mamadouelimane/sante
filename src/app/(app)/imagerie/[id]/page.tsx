import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, Field, Input, LinkButton, Notice, PageHeader, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { age, dateTimeFr, fcfa, fullName } from "@/lib/format";
import { IMAGING_STATUS, MODALITY } from "@/lib/labels";
import { addAddendum, cancelImaging, decideAiRead, performImaging, requestRemoteReading, saveReport, scheduleImaging } from "../actions";
import { RadioAiUpload } from "@/components/radio-ai";
import { viewerLink } from "@/lib/pacs";
import { Dictation } from "@/components/dictation";
import { aiOn, getAi } from "@/lib/ai-settings";

export const metadata = { title: "Examen d'imagerie" };
const OK: Record<string, string> = {
  demandee: "Demande envoyée au service d'imagerie.", planifiee: "Rendez-vous enregistré.", realisee: "Examen réalisé : il attend le compte rendu.",
  brouillon: "Compte rendu enregistré (brouillon).", validee: "Compte rendu validé et signé : il est visible par le prescripteur.",
  addendum: "Addendum ajouté.", ia_reprise: "Pré-lecture reprise dans le brouillon du compte rendu : corrigez-la avant de valider.", ia_ecartee: "Pré-lecture écartée.", annulee: "Demande annulée.",
};

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "medecin", "infirmier", "imagerie", "direction"]);
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const ai = await getAi(supabase);
  const dictee = aiOn(ai, "dictee");
  const { data: o } = await supabase.from("imaging_orders")
    .select("*, patient:patients(id, first_name, last_name, file_number, sex, birth_date, allergies), requester:profiles!imaging_orders_requested_by_fkey(full_name), performer:profiles!imaging_orders_performed_by_fkey(full_name), validator:profiles!imaging_orders_validated_by_fkey(full_name), exam:imaging_exams(preparation)")
    .eq("id", id).maybeSingle();
  if (!o) notFound();
  const p = o.patient as { id: string; first_name: string; last_name: string; file_number: string; sex: string | null; birth_date: string | null; allergies: string[] };
  const who = (x: unknown) => (x as { full_name: string } | null)?.full_name ?? "—";
  const prep = (o.exam as { preparation: string | null } | null)?.preparation;
  const tech = can(staff, ["admin", "imagerie", "medecin"]);
  const doctor = can(staff, ["admin", "medecin"]);
  const open = !["validee", "annulee"].includes(o.status);
  await supabase.rpc("log_access", { p_patient: p.id, p_resource: "imagerie", p_resource_id: id });
  const [{ data: pacs }, { data: partners }] = await Promise.all([
    supabase.from("pacs_settings").select("mode, viewer_url").maybeSingle(),
    supabase.from("partner_facilities").select("id, name").eq("active", true).not("linked_clinic_id", "is", null).order("name"),
  ]);
  const viewer = viewerLink(pacs?.viewer_url, o.study_uid);
  const radioAi = aiOn(ai, "radio") && o.modality === "radiographie" && can(staff, ["admin", "medecin", "imagerie"]);
  const { data: reads } = radioAi || o.status === "validee"
    ? await supabase.from("imaging_ai_reads").select("id, provider, model, quality, tb_suspicion, urgent, findings, conclusion, anomalies, limits, decision, decision_note, created_at, decider:profiles!imaging_ai_reads_decided_by_fkey(full_name)").eq("order_id", id).order("created_at", { ascending: false })
    : { data: [] };
  const TB: Record<string, string> = { faible: "Faible", moderee: "Modérée", forte: "Forte", non_evaluable: "Non évaluable" };

  return (
    <>
      <PageHeader title={`${o.number} · ${o.exam_name}`} subtitle={`${fullName(p)} · ${p.file_number}${p.birth_date ? ` · ${age(p.birth_date)} ans` : ""}${p.sex ? ` · ${p.sex}` : ""}`}
        actions={<>
          {o.status === "validee" && <LinkButton variant="secondary" href={`/imagerie/${id}/imprimer`}>Imprimer le compte rendu</LinkButton>}
          <LinkButton variant="secondary" href={`/patients/${p.id}`}>Dossier patient</LinkButton>
        </>} />
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="flex flex-col gap-6 lg:col-span-2">
          <Card title="Demande">
            <dl className="grid gap-3 text-sm sm:grid-cols-2" data-imaging-status={o.status}>
              <div><dt className="text-muted">Statut</dt><dd className="flex flex-wrap gap-1"><Badge tone={IMAGING_STATUS[o.status]?.tone}>{IMAGING_STATUS[o.status]?.label}</Badge>{o.urgency === "urgente" && <Badge tone="danger">Urgent</Badge>}{o.critical && <Badge tone="danger">Résultat critique</Badge>}</dd></div>
              <div><dt className="text-muted">Modalité</dt><dd>{MODALITY[o.modality]}{o.ionizing ? " · irradiant" : ""}</dd></div>
              <div className="sm:col-span-2"><dt className="text-muted">Renseignements cliniques</dt><dd className="whitespace-pre-wrap">{o.clinical_info}</dd></div>
              {o.question && <div className="sm:col-span-2"><dt className="text-muted">Question posée</dt><dd>{o.question}</dd></div>}
              {o.pregnancy !== "na" && <div><dt className="text-muted">Grossesse possible</dt><dd>{{ non: "Non", oui: "Oui", inconnue: "Ne sait pas" }[o.pregnancy as "non"]}</dd></div>}
              <div><dt className="text-muted">Demandé par</dt><dd>{who(o.requester)} · {dateTimeFr(o.created_at)}</dd></div>
              {o.scheduled_at && <div><dt className="text-muted">Rendez-vous</dt><dd>{dateTimeFr(o.scheduled_at)}</dd></div>}
              {o.performed_at && <div><dt className="text-muted">Réalisé</dt><dd>{dateTimeFr(o.performed_at)} · {who(o.performer)}</dd></div>}
              {o.dose && <div><dt className="text-muted">Dose délivrée</dt><dd>{o.dose}</dd></div>}
              {o.technique && <div className="sm:col-span-2"><dt className="text-muted">Technique</dt><dd>{o.technique}</dd></div>}
              {o.study_uid && <div className="sm:col-span-2" data-etude><dt className="text-muted">Étude DICOM</dt><dd>Reçue le {dateTimeFr(o.study_received_at)}{o.study_series ? ` · ${o.study_series} série(s)` : ""}{o.study_instances ? ` · ${o.study_instances} image(s)` : ""} · <span className="font-mono text-xs">{o.study_uid}</span>
                {viewer && <> · <a className="font-semibold text-primary underline" href={viewer} target="_blank" rel="noreferrer" data-visionneuse>Ouvrir dans la visionneuse</a></>}</dd></div>}
              {!o.study_uid && pacs?.mode === "actif" && <div className="sm:col-span-2"><dt className="text-muted">Images</dt><dd className="text-muted">N° d&apos;accès DICOM <span className="font-mono">{o.number}</span> : en attente des images du PACS.</dd></div>}
              {o.pacs_url && <div className="sm:col-span-2"><dt className="text-muted">Images</dt><dd><a className="text-primary underline" href={o.pacs_url} target="_blank" rel="noreferrer">Ouvrir les images (PACS)</a></dd></div>}
              {o.cancel_reason && <div className="sm:col-span-2"><dt className="text-muted">Motif d&apos;annulation</dt><dd>{o.cancel_reason}</dd></div>}
            </dl>
            {prep && open && <p className="mt-4 rounded-lg bg-warn-soft p-3 text-sm"><b>Préparation du patient :</b> {prep}</p>}
            {p.allergies?.length > 0 && <p className="mt-2 text-sm text-danger">Allergies : {p.allergies.join(", ")}</p>}
          </Card>

          {o.status === "realisee" && can(staff, ["admin", "medecin", "imagerie"]) && (partners ?? []).length > 0 && (
            <Card title="Lecture à distance (télé-radiologie)">
              <form action={requestRemoteReading.bind(null, o.id)} className="flex flex-wrap items-end gap-3" data-teleradio>
                <Field label="Radiologie de l'établissement partenaire"><select name="facility_id" required className="rounded-lg border border-line px-3 py-2 text-sm">{(partners ?? []).map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select></Field>
                <Field label="Précision (facultatif)"><Input name="note" placeholder="Comparer avec l'examen de mars" /></Field>
                <Submit variant="secondary">Demander la lecture</Submit>
              </form>
              <p className="mt-2 text-xs text-muted">Le cas est transmis anonymisé avec le lien de la visionneuse ; le compte rendu reste rédigé et signé ici à partir de l&apos;avis reçu.</p>
            </Card>
          )}

          {((radioAi && o.status === "realisee") || (reads ?? []).length > 0) && (
            <Card title="Pré-lecture par l'intelligence artificielle">
              <div className="flex flex-col gap-3 text-sm" data-ai-reads>
                <p className="text-xs text-muted">Aide à la lecture : elle ne remplace pas l&apos;interprétation du radiologue, seul signataire du compte rendu. L&apos;image envoyée n&apos;est pas conservée.</p>
                {(reads ?? []).map((r) => (
                  <div key={r.id} className="rounded-lg border border-line p-3" data-ai-read={r.decision ?? "en_attente"}>
                    <div className="flex flex-wrap items-center gap-1">
                      <Badge tone={r.tb_suspicion === "forte" ? "danger" : r.tb_suspicion === "moderee" ? "warn" : "neutral"}>Suspicion de tuberculose : {TB[r.tb_suspicion ?? "non_evaluable"]}</Badge>
                      {r.urgent && <Badge tone="danger">Signe d&apos;urgence</Badge>}
                      <Badge tone={r.quality === "insuffisante" ? "warn" : "neutral"}>Qualité {r.quality}</Badge>
                      <span className="text-xs text-muted">{dateTimeFr(r.created_at)} · {r.provider} {r.model}</span>
                    </div>
                    <p className="mt-2 whitespace-pre-wrap">{r.findings}</p>
                    <p className="mt-1 font-semibold">{r.conclusion}</p>
                    {(r.anomalies as { zone: string; description: string }[]).length > 0 && <ul className="mt-1 list-disc pl-5 text-xs">{(r.anomalies as { zone: string; description: string }[]).map((a, i) => <li key={i}>{a.zone} : {a.description}</li>)}</ul>}
                    {r.limits && <p className="mt-1 text-xs text-muted">Limites : {r.limits}</p>}
                    {r.decision ? (
                      <p className="mt-2 text-xs text-muted">{r.decision === "reprise" ? "Reprise dans le compte rendu" : `Écartée${r.decision_note ? ` : ${r.decision_note}` : ""}`} par {who(r.decider)}</p>
                    ) : o.status === "realisee" && tech && (
                      <div className="mt-2 flex flex-wrap items-end gap-2">
                        <form action={decideAiRead.bind(null, id, r.id, "reprise")}><Submit variant="secondary" pendingText="…">Reprendre dans le compte rendu</Submit></form>
                        <form action={decideAiRead.bind(null, id, r.id, "ecartee")} className="flex flex-wrap items-end gap-2">
                          <Input name="note" placeholder="Motif (ex. : cliché mal centré)" className="w-56" />
                          <Submit variant="ghost" pendingText="…">Écarter</Submit>
                        </form>
                      </div>
                    )}
                  </div>
                ))}
                {radioAi && o.status === "realisee" && <RadioAiUpload orderId={id} />}
              </div>
            </Card>
          )}

          {(o.status === "realisee" || o.status === "validee") && (
            <Card title={o.status === "validee" ? "Compte rendu validé" : "Compte rendu"}>
              {o.status === "validee" || !(tech) ? (
                <div className="flex flex-col gap-3 text-sm" data-report>
                  <div><div className="text-muted">Résultats</div><p className="whitespace-pre-wrap">{o.findings ?? "—"}</p></div>
                  <div><div className="text-muted">Conclusion</div><p className="whitespace-pre-wrap font-semibold">{o.conclusion ?? "—"}</p></div>
                  {o.validated_at && <p className="text-xs text-muted">Validé et signé par {who(o.validator)} le {dateTimeFr(o.validated_at)}</p>}
                  {o.addendum && <div className="rounded-lg border border-line p-3"><div className="text-muted">Addendum</div><p className="whitespace-pre-wrap">{o.addendum}</p></div>}
                  {o.status === "validee" && doctor && (
                    <form action={addAddendum.bind(null, id)} className="flex flex-col gap-2 border-t border-line pt-3">
                      <Field label="Ajouter un addendum (le compte rendu signé n'est pas modifiable)"><Textarea name="addendum" rows={2} required /></Field>
                      <div><Submit variant="secondary">Ajouter l&apos;addendum</Submit></div>
                    </form>
                  )}
                </div>
              ) : (
                <form action={saveReport.bind(null, id)} className="flex flex-col gap-3">
                  <Field label="Résultats"><Textarea name="findings" rows={6} defaultValue={o.findings ?? ""} /></Field>
                  {dictee && <Dictation target="findings" label="résultats d'imagerie" />}
                  <Field label="Conclusion *"><Textarea name="conclusion" rows={3} defaultValue={o.conclusion ?? ""} /></Field>
                  <Field label="Lien vers les images (PACS)"><Input name="pacs_url" type="url" defaultValue={o.pacs_url ?? ""} placeholder="https://…" /></Field>
                  <label className="flex items-center gap-2 text-sm font-semibold text-danger"><input type="checkbox" name="critical" value="1" defaultChecked={o.critical} className="h-4 w-4" />Résultat critique : alerter immédiatement le prescripteur</label>
                  <div className="flex flex-wrap gap-2">
                    <Submit variant="secondary">Enregistrer le brouillon</Submit>
                    {doctor && <Submit name="validate" value="1">Valider et signer</Submit>}
                  </div>
                  {!doctor && <p className="text-xs text-muted">La validation est réservée au médecin radiologue.</p>}
                </form>
              )}
            </Card>
          )}
        </div>

        <div className="flex flex-col gap-6">
          {open && tech && (o.status === "demandee" || o.status === "planifiee") && (
            <Card title="Rendez-vous">
              <form action={scheduleImaging.bind(null, id)} className="flex flex-col gap-3">
                <Field label="Date et heure"><Input type="datetime-local" name="scheduled_at" required /></Field>
                <Submit variant="secondary">{o.status === "planifiee" ? "Déplacer le rendez-vous" : "Planifier"}</Submit>
              </form>
            </Card>
          )}
          {open && tech && (o.status === "demandee" || o.status === "planifiee") && (
            <Card title="Réalisation">
              <form action={performImaging.bind(null, id)} className="flex flex-col gap-3">
                <Field label="Technique / incidences"><Input name="technique" placeholder="Ex. : face debout, profil gauche" /></Field>
                {o.ionizing && <Field label="Dose délivrée *" hint="Radioprotection : PDS (Gy·cm²) ou PDL (mGy·cm)."><Input name="dose" required placeholder="Ex. : PDS 0,12 Gy·cm²" /></Field>}
                <Field label="Lien vers les images (PACS)"><Input name="pacs_url" type="url" placeholder="https://…" /></Field>
                <Submit>Examen réalisé</Submit>
              </form>
            </Card>
          )}
          <Card title="Facturation">
            <p className="text-sm">{o.exam_name} · <b>{fcfa(o.price)}</b></p>
            {can(staff, ["admin"]) && o.status !== "annulee" && <Link className="mt-2 inline-block text-sm text-primary" href={`/factures/nouvelle?patient=${p.id}&imagerie=${id}`}>Facturer cet examen →</Link>}
          </Card>
          {open && can(staff, ["admin", "medecin", "infirmier", "imagerie"]) && (
            <Card title="Annuler la demande">
              <form action={cancelImaging.bind(null, id)} className="flex flex-col gap-3">
                <Field label="Motif *"><Input name="cancel_reason" required /></Field>
                <Submit variant="ghost">Annuler la demande</Submit>
              </form>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
