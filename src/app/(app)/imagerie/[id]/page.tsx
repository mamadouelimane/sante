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
import { CONTRAST, FOLLOWUP_STATUS, MRI_QUESTIONS, MRI_RESULT, RADPEER, RADS, radsCat } from "@/lib/imaging-safety";
import { criticalCall, decideMri, peerReview, recordReaction, saveMriScreening, saveProtocol } from "../safety-actions";
import { addImplant, applyProtocol, removeImplant, saveAcquisition } from "../more-actions";
import { IMPLANT_KIND, MR_STATUS, PROTO_CONTRAST, REJECT_REASON } from "@/lib/imaging-more";
import { ReportTemplatePicker } from "@/components/report-template-picker";

export const metadata = { title: "Examen d'imagerie" };
const OK: Record<string, string> = {
  demandee: "Demande envoyée au service d'imagerie.", planifiee: "Rendez-vous enregistré.", realisee: "Examen réalisé : il attend le compte rendu.",
  brouillon: "Compte rendu enregistré (brouillon).", validee: "Compte rendu validé et signé : il est visible par le prescripteur.",
  addendum: "Addendum ajouté.", irm_apte: "Questionnaire IRM signé : patient apte.", irm_avis: "Questionnaire IRM signé : avis du radiologue demandé avant l'examen.",
  irm_decision: "Décision du radiologue enregistrée.", protocole: "Protocole enregistré.", reaction: "Réaction notée et ajoutée aux allergies du patient.",
  appel: "Transmission du résultat critique tracée.", relecture: "Relecture enregistrée.", ia_reprise: "Pré-lecture reprise dans le brouillon du compte rendu : corrigez-la avant de valider.", ia_ecartee: "Pré-lecture écartée.", annulee: "Demande annulée.",
  cliches: "Clichés enregistrés.", implant: "Implant ajouté au dossier du patient.", implant_retire: "Implant retiré du registre.",
};

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "medecin", "infirmier", "imagerie", "direction"]);
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const ai = await getAi(supabase);
  const dictee = aiOn(ai, "dictee");
  const { data: o } = await supabase.from("imaging_orders")
    .select("*, patient:patients(id, first_name, last_name, file_number, sex, birth_date, allergies), requester:profiles!imaging_orders_requested_by_fkey(full_name), performer:profiles!imaging_orders_performed_by_fkey(full_name), validator:profiles!imaging_orders_validated_by_fkey(full_name), exam:imaging_exams(preparation, contrast, body_part), protocoler:profiles!imaging_orders_protocoled_by_fkey(full_name), device:imaging_devices(name, room)")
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
  const contrast = (o.exam as { contrast: string } | null)?.contrast ?? "aucun";
  const since = new Date(Date.now() - 365 * 86400000).toISOString();
  const [{ data: scr }, { data: devices }, { data: calls }, { data: peers }, { data: recent }, { data: egfr }, { data: fups }] = await Promise.all([
    supabase.from("mri_screenings").select("*, screener:profiles!mri_screenings_screened_by_fkey(full_name), decider:profiles!mri_screenings_decided_by_fkey(full_name)").eq("order_id", id).maybeSingle(),
    supabase.from("imaging_devices").select("id, name, room").eq("modality", o.modality).eq("active", true).order("name"),
    supabase.from("imaging_critical_calls").select("*, caller:profiles!imaging_critical_calls_called_by_fkey(full_name)").eq("order_id", id).order("detected_at"),
    supabase.from("imaging_peer_reviews").select("id, score, comment, reviewed_at, reviewer, rev:profiles!imaging_peer_reviews_reviewer_fkey(full_name)").eq("order_id", id),
    supabase.from("imaging_orders").select("id, number, exam_name, modality, ionizing, created_at, status").eq("patient_id", p.id).neq("id", id).neq("status", "annulee").gte("created_at", since).order("created_at", { ascending: false }),
    supabase.rpc("egfr_latest", { p_patient: p.id }),
    supabase.from("imaging_followups").select("id, recommendation, due_on, status").eq("order_id", id),
  ]);
  const xray = ["radiographie", "mammographie"].includes(o.modality);
  const clinical = can(staff, ["admin", "medecin", "infirmier", "imagerie"]);
  const bodyPart = (o.exam as { body_part?: string | null } | null)?.body_part ?? null;
  const [{ data: protos }, { data: templates }, { data: implants }, { data: gado }, { data: acq }, { data: priors }] = await Promise.all([
    ["scanner", "irm"].includes(o.modality) && doctor && open ? supabase.from("imaging_protocols").select("id, name, field, contrast, sequences").eq("modality", o.modality).eq("active", true).order("name") : Promise.resolve({ data: [] }),
    tech && o.status === "realisee" ? supabase.from("imaging_report_templates").select("id, name, technique, findings, conclusion").eq("modality", o.modality).eq("active", true).order("name") : Promise.resolve({ data: [] }),
    o.modality === "irm" && clinical ? supabase.from("patient_implants").select("id, kind, label, mr_status, conditions, implanted_on, card_seen").eq("patient_id", p.id).eq("active", true).order("created_at") : Promise.resolve({ data: [] }),
    o.modality === "irm" ? supabase.from("imaging_orders").select("id, number, performed_at, contrast_product").eq("patient_id", p.id).eq("modality", "irm").eq("contrast_used", true).in("status", ["realisee", "validee"]).neq("id", id).order("performed_at", { ascending: false }) : Promise.resolve({ data: [] }),
    xray ? supabase.from("xray_acquisitions").select("*, technician:profiles!xray_acquisitions_technician_id_fkey(full_name)").eq("order_id", id).maybeSingle() : Promise.resolve({ data: null }),
    supabase.from("imaging_orders").select("id, number, exam_name, modality, validated_at, conclusion, exam:imaging_exams(body_part)").eq("patient_id", p.id).eq("status", "validee").neq("id", id).order("validated_at", { ascending: false }).limit(30),
  ]);
  const prior = (priors ?? []).filter((x) => x.modality === o.modality || (bodyPart && (x.exam as { body_part?: string | null } | null)?.body_part === bodyPart)).slice(0, 5);
  const g = (egfr as { egfr: number | null; measured_on: string | null }[] | null)?.[0];
  const dup = (recent ?? []).filter((r) => r.exam_name === o.exam_name && Date.now() - new Date(r.created_at).getTime() < 30 * 86400000);
  const irradiating = (recent ?? []).filter((r) => r.ionizing).length;
  const needProtocol = ["scanner", "irm"].includes(o.modality);
  const cat = radsCat(o.rads_system, o.rads_category);
  const TB: Record<string, string> = { faible: "Faible", moderee: "Modérée", forte: "Forte", non_evaluable: "Non évaluable" };

  return (
    <>
      <PageHeader title={`${o.number} · ${o.exam_name}`} subtitle={`${fullName(p)} · ${p.file_number}${p.birth_date ? ` · ${age(p.birth_date)} ans` : ""}${p.sex ? ` · ${p.sex}` : ""}`}
        actions={<>
          {o.status === "validee" && <LinkButton variant="secondary" href={`/imagerie/${id}/imprimer`}>Imprimer le compte rendu</LinkButton>}
          <LinkButton variant="secondary" href={`/patients/${p.id}`}>Dossier patient</LinkButton>
        </>} />
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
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
              {o.device && <div><dt className="text-muted">Appareil</dt><dd>{(o.device as { name: string }).name}</dd></div>}
              {contrast !== "aucun" && <div><dt className="text-muted">Injection prévue</dt><dd>{CONTRAST[contrast]}</dd></div>}
              {(contrast !== "aucun" || o.contrast_used) && <div data-dfg><dt className="text-muted">Fonction rénale (DFG CKD-EPI)</dt><dd>{g?.egfr != null ? <>{g.egfr} ml/min/1,73 m² · {g.measured_on}{g.egfr < 30 && <Badge tone="danger">&lt; 30</Badge>}</> : <span className="text-warn">Pas de créatinine connue</span>}</dd></div>}
              {o.contrast_used && <div className="sm:col-span-2" data-contraste><dt className="text-muted">Produit injecté</dt><dd>{o.contrast_product} · {o.contrast_dose} · lot {o.contrast_lot}{o.contrast_override ? ` · justification : ${o.contrast_override}` : ""}</dd></div>}
              {o.contrast_reaction && <div className="sm:col-span-2"><dt className="text-muted">Réaction au produit de contraste</dt><dd className="text-danger">{o.contrast_reaction}</dd></div>}
              {(o.ctdivol != null || o.dlp != null || o.dap != null) && <div className="sm:col-span-2" data-doses><dt className="text-muted">Indicateurs de dose</dt><dd>{[o.ctdivol != null && `CTDIvol ${o.ctdivol} mGy`, o.dlp != null && `PDL ${o.dlp} mGy·cm`, o.dap != null && `PDS ${o.dap} Gy·cm²`].filter(Boolean).join(" · ")}</dd></div>}
            </dl>
            {(dup.length > 0 || (o.ionizing && irradiating >= 3)) && open && (
              <div className="mt-4 rounded-lg bg-warn-soft p-3 text-sm" data-pertinence>
                {dup.length > 0 && <p><b>Examen identique récent :</b> {dup.map((d) => <Link key={d.id} className="text-primary underline" href={`/imagerie/${d.id}`}>{d.number} du {dateTimeFr(d.created_at)}</Link>)}. Vérifiez la pertinence avant de le refaire.</p>}
                {o.ionizing && irradiating >= 3 && <p><b>Radioprotection :</b> {irradiating} examens irradiants sur les 12 derniers mois. Une échographie ou une IRM répond-elle à la question ?</p>}
              </div>
            )}
            {prep && open && <p className="mt-4 rounded-lg bg-warn-soft p-3 text-sm"><b>Préparation du patient :</b> {prep}</p>}
            {p.allergies?.length > 0 && <p className="mt-2 text-sm text-danger">Allergies : {p.allergies.join(", ")}</p>}
          </Card>

          {needProtocol && (o.protocol || (open && doctor && ["demandee", "planifiee"].includes(o.status))) && (
            <Card title="Protocole du radiologue">
              {o.protocol && <p className="whitespace-pre-wrap text-sm" data-protocole>{o.protocol}<span className="block text-xs text-muted">Fixé par {who(o.protocoler)} le {dateTimeFr(o.protocoled_at)}</span></p>}
              {open && doctor && ["demandee", "planifiee"].includes(o.status) && (
                <>
                {(protos ?? []).length > 0 && (
                  <form action={applyProtocol.bind(null, id)} className="mt-3 flex flex-wrap items-end gap-2" data-protocole-biblio>
                    <Field label="Bibliothèque de protocoles"><select name="protocol_id" className="rounded-lg border border-line px-3 py-2 text-sm">{(protos ?? []).map((x) => <option key={x.id} value={x.id}>{x.name}{x.field && x.field !== "tous" ? ` · ${x.field}` : ""} · {PROTO_CONTRAST[x.contrast]}</option>)}</select></Field>
                    <Submit variant="secondary">Appliquer</Submit>
                    <Link className="text-xs text-primary" href="/imagerie/protocoles">Gérer la bibliothèque</Link>
                  </form>
                )}
                <form action={saveProtocol.bind(null, id)} className="mt-3 flex flex-col gap-2">
                  <Field label={o.protocol ? "Modifier le protocole" : "Protocole (pertinence vérifiée, séquences, injection, préparation)"} hint="Obligatoire avant le rendez-vous en scanner et en IRM.">
                    <Textarea name="protocol" rows={3} defaultValue={o.protocol ?? ""} placeholder={o.modality === "irm" ? "IRM encéphale : T1, T2, FLAIR, diffusion, T1 gado 3D" : "Scanner thoraco-abdomino-pelvien, temps portal, 1,5 ml/kg"} />
                  </Field>
                  <div><Submit variant="secondary">Enregistrer le protocole</Submit></div>
                </form>
                </>
              )}
            </Card>
          )}

          {o.modality === "irm" && (
            <Card title="Sécurité IRM">
              {clinical && (
                <div className="mb-4 flex flex-col gap-2 rounded-lg border border-line p-3 text-sm" data-implants>
                  <p className="font-semibold">Implants connus du patient</p>
                  {(implants ?? []).length === 0 && <p className="text-muted">Aucun implant enregistré.</p>}
                  {(implants ?? []).map((m) => (
                    <div key={m.id} className="flex flex-wrap items-center gap-2" data-implant={m.mr_status}>
                      <Badge tone={MR_STATUS[m.mr_status].tone}>{MR_STATUS[m.mr_status].label}</Badge>
                      <span>{IMPLANT_KIND[m.kind]} : {m.label}{m.implanted_on ? ` · posé le ${m.implanted_on}` : ""}{m.card_seen ? " · carte vue" : ""}</span>
                      {m.conditions && <span className="w-full text-xs text-muted">Conditions : {m.conditions}</span>}
                      {doctor && <form action={removeImplant.bind(null, `/imagerie/${id}`, m.id)}><Submit variant="ghost" pendingText="…">Retirer</Submit></form>}
                    </div>
                  ))}
                  {(implants ?? []).some((m) => ["mr_dangereux", "inconnu"].includes(m.mr_status)) && <p className="text-danger">Implant incompatible ou de statut inconnu : décision du radiologue avant l&apos;examen.</p>}
                  <details>
                    <summary className="cursor-pointer text-xs font-semibold text-primary">Ajouter un implant</summary>
                    <form action={addImplant.bind(null, `/imagerie/${id}`, p.id)} className="mt-2 grid gap-2 sm:grid-cols-2" data-implant-form>
                      <Field label="Type"><select name="kind" className="rounded-lg border border-line px-3 py-2 text-sm">{Object.entries(IMPLANT_KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
                      <Field label="Désignation, marque, modèle *"><Input name="label" required /></Field>
                      <Field label="Statut IRM (notice ou carte du dispositif)"><select name="mr_status" className="rounded-lg border border-line px-3 py-2 text-sm">{Object.entries(MR_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></Field>
                      <Field label="Date de pose"><Input name="implanted_on" type="date" /></Field>
                      <Field label="Conditions (obligatoires si « sous conditions »)" className="sm:col-span-2"><Input name="conditions" placeholder="1,5 T maximum, DAS corps entier ≤ 2 W/kg, mode IRM activé" /></Field>
                      <label className="flex items-center gap-2 text-xs"><input type="checkbox" name="card_seen" value="1" />Carte du porteur vue</label>
                      <div><Submit variant="secondary">Ajouter</Submit></div>
                    </form>
                  </details>
                </div>
              )}
              <p className="mb-3 text-sm" data-gadolinium>Injections de gadolinium antérieures : <b>{(gado ?? []).length}</b>{(gado ?? []).length > 0 && <> · dernière le {dateTimeFr((gado ?? [])[0].performed_at)}{(gado ?? [])[0].contrast_product ? ` (${(gado ?? [])[0].contrast_product})` : ""}</>}</p>
              {scr && (
                <div className="mb-3 flex flex-col gap-1 text-sm" data-irm={scr.result}>
                  <div className="flex flex-wrap items-center gap-2"><Badge tone={MRI_RESULT[scr.result].tone}>{MRI_RESULT[scr.result].label}</Badge><span className="text-xs text-muted">Questionnaire signé par le patient · {who(scr.screener)} · {dateTimeFr(scr.screened_at)}</span></div>
                  {MRI_QUESTIONS.filter((q) => (scr.items as Record<string, string>)[q.key] !== "non").map((q) => <p key={q.key} className={q.hard ? "text-danger" : ""}>{q.label} : <b>{(scr.items as Record<string, string>)[q.key] === "oui" ? "oui" : "ne sait pas"}</b></p>)}
                  {scr.implant_details && <p>Précisions : {scr.implant_details}</p>}
                  {scr.decided_at && <p>Décision : {scr.decision_note} — {who(scr.decider)}, {dateTimeFr(scr.decided_at)}</p>}
                </div>
              )}
              {scr?.result === "a_valider" && doctor && open && (
                <form action={decideMri.bind(null, id)} className="mb-4 flex flex-col gap-2 rounded-lg border border-warn p-3" data-irm-decision>
                  <Field label="Décision du radiologue"><select name="result" className="rounded-lg border border-line px-3 py-2 text-sm"><option value="apte_sous_conditions">Apte sous conditions</option><option value="apte">Apte (dispositif compatible)</option><option value="contre_indication">Contre-indication</option></select></Field>
                  <Field label="Motivation et conditions *"><Textarea name="note" rows={2} placeholder="Pacemaker IRM-compatible (carte patient vue), 1,5 T, mode MRI programmé par le cardiologue" /></Field>
                  <div><Submit>Enregistrer la décision</Submit></div>
                </form>
              )}
              {open && tech && ["demandee", "planifiee"].includes(o.status) && (
                <details open={!scr}>
                  <summary className="cursor-pointer text-sm font-semibold">{scr ? "Refaire le questionnaire" : "Questionnaire de sécurité (obligatoire avant l'examen)"}</summary>
                  <form action={saveMriScreening.bind(null, id)} className="mt-3 flex flex-col gap-2 text-sm" data-irm-form>
                    {MRI_QUESTIONS.map((q) => (
                      <fieldset key={q.key} className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-1">
                        <legend className="sr-only">{q.label}</legend><span className={q.hard ? "font-medium" : ""}>{q.label}</span>
                        <span className="flex gap-3">{[["non", "Non"], ["oui", "Oui"], ["ne_sait_pas", "Ne sait pas"]].map(([v, l]) => <label key={v} className="flex items-center gap-1"><input type="radio" name={`q_${q.key}`} value={v} required />{l}</label>)}</span>
                      </fieldset>
                    ))}
                    <Field label="Type, marque et date de pose des implants (si oui ou ne sait pas)"><Textarea name="implant_details" rows={2} /></Field>
                    <Field label="Poids (kg)"><Input name="weight_kg" inputMode="decimal" className="w-28" /></Field>
                    <label className="flex items-center gap-2 font-semibold"><input type="checkbox" name="signed" value="1" className="h-4 w-4" />Questionnaire relu avec le patient et signé (ou par son représentant)</label>
                    <div><Submit>Enregistrer le questionnaire</Submit></div>
                  </form>
                </details>
              )}
            </Card>
          )}

          {(calls ?? []).length > 0 && (
            <Card title="Résultat critique : transmission">
              <div className="flex flex-col gap-3 text-sm">
                {(calls ?? []).map((c) => (
                  <div key={c.id} data-critique={c.status} className="rounded-lg border border-line p-3">
                    <p><Badge tone={c.status === "appele" ? "ok" : "danger"}>{c.status === "appele" ? "Transmis" : c.status === "injoignable" ? "Prescripteur injoignable" : "À transmettre"}</Badge> <span className="text-xs text-muted">détecté {dateTimeFr(c.detected_at)}{c.escalated_at ? " · relancé" : ""}</span></p>
                    {c.called_at && <p className="mt-1">{c.status === "appele" ? `Transmis à ${c.recipient}${c.read_back ? " (relecture confirmée)" : ""}` : c.note} · {who(c.caller)} · {dateTimeFr(c.called_at)}</p>}
                    {c.status === "a_appeler" && tech && (
                      <form action={criticalCall.bind(null, id, c.id)} className="mt-2 flex flex-wrap items-end gap-2">
                        <Field label="Personne prévenue"><Input name="recipient" placeholder="Dr Ndiaye (téléphone)" /></Field>
                        <label className="flex items-center gap-1 text-xs"><input type="checkbox" name="read_back" value="1" />A reformulé le résultat</label>
                        <Field label="Note"><Input name="note" placeholder="3 appels sans réponse" /></Field>
                        <select name="status" className="rounded-lg border border-line px-2 py-2 text-sm"><option value="appele">Transmis</option><option value="injoignable">Injoignable</option></select>
                        <Submit variant="secondary">Tracer l&apos;appel</Submit>
                      </form>
                    )}
                  </div>
                ))}
              </div>
            </Card>
          )}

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
                  {o.rads_system && <p data-rads><Badge tone={cat && cat.months === 0 ? "danger" : "neutral"}>{o.rads_system} {o.rads_category}</Badge> {cat?.label}</p>}
                  {o.recommendation && <div><div className="text-muted">Recommandation</div><p>{o.recommendation}</p></div>}
                  {(fups ?? []).map((u) => <p key={u.id} className="text-xs" data-suivi>Suivi avant le {u.due_on} : <Badge tone={FOLLOWUP_STATUS[u.status].tone}>{FOLLOWUP_STATUS[u.status].label}</Badge></p>)}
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
                  <ReportTemplatePicker templates={templates ?? []} />
                  <Field label="Résultats"><Textarea name="findings" rows={6} defaultValue={o.findings ?? ""} /></Field>
                  {dictee && <Dictation target="findings" label="résultats d'imagerie" />}
                  <Field label="Conclusion *"><Textarea name="conclusion" rows={3} defaultValue={o.conclusion ?? ""} /></Field>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <Field label="Classification structurée"><select name="rads_system" defaultValue={o.rads_system ?? ""} className="rounded-lg border border-line px-3 py-2 text-sm"><option value="">Aucune</option>{Object.entries(RADS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></Field>
                    <Field label="Catégorie"><select name="rads_category" defaultValue={o.rads_category ?? ""} className="rounded-lg border border-line px-3 py-2 text-sm"><option value="">—</option>{Object.entries(RADS).map(([k, v]) => <optgroup key={k} label={k}>{v.cats.map((c) => <option key={k + c.code} value={c.code}>{k} {c.code} · {c.label} ({c.action})</option>)}</optgroup>)}</select></Field>
                    <Field label="Suivi à (mois)" hint="0 = sans délai. Laisser vide : aucun suivi."><Input name="followup_months" type="number" min={0} max={60} defaultValue={o.followup_months ?? ""} /></Field>
                  </div>
                  <Field label="Recommandation au prescripteur"><Input name="recommendation" defaultValue={o.recommendation ?? ""} placeholder="Contrôle échographique à 6 mois" /></Field>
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

          {o.status === "validee" && ((peers ?? []).length > 0 || doctor) && (
            <Card title="Double lecture (RADPEER)">
              <div className="flex flex-col gap-2 text-sm">
                {(peers ?? []).map((r) => <p key={r.id} data-relecture={r.score}><Badge tone={RADPEER[r.score].tone}>{RADPEER[r.score].label}</Badge> {r.comment} <span className="text-xs text-muted">· {who(r.rev)} · {dateTimeFr(r.reviewed_at)}</span></p>)}
                {doctor && o.validated_by !== staff.id && !(peers ?? []).some((r) => r.reviewer === staff.id) && (
                  <form action={peerReview.bind(null, id)} className="flex flex-wrap items-end gap-2">
                    <Field label="Score"><select name="score" className="rounded-lg border border-line px-3 py-2 text-sm">{Object.entries(RADPEER).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></Field>
                    <Field label="Commentaire (obligatoire en cas d'écart)"><Input name="comment" className="w-72" /></Field>
                    <Submit variant="secondary">Enregistrer la relecture</Submit>
                  </form>
                )}
              </div>
            </Card>
          )}
        </div>

        <div className="flex flex-col gap-6">
          {open && tech && (o.status === "demandee" || o.status === "planifiee") && (
            <Card title="Rendez-vous">
              <form action={scheduleImaging.bind(null, id)} className="flex flex-col gap-3">
                <Field label="Date et heure"><Input type="datetime-local" name="scheduled_at" required /></Field>
                {(devices ?? []).length > 0 && <Field label="Appareil"><select name="device_id" defaultValue={o.device_id ?? ""} className="rounded-lg border border-line px-3 py-2 text-sm"><option value="">Non attribué</option>{(devices ?? []).map((d) => <option key={d.id} value={d.id}>{d.name}{d.room ? ` · ${d.room}` : ""}</option>)}</select></Field>}
                {needProtocol && !o.protocol && <p className="text-xs text-warn">Le protocole du radiologue est requis avant le rendez-vous.</p>}
                <Submit variant="secondary">{o.status === "planifiee" ? "Déplacer le rendez-vous" : "Planifier"}</Submit>
              </form>
            </Card>
          )}
          {open && tech && (o.status === "demandee" || o.status === "planifiee") && (
            <Card title="Réalisation">
              <form action={performImaging.bind(null, id)} className="flex flex-col gap-3">
                <Field label="Technique / incidences"><Input name="technique" placeholder="Ex. : face debout, profil gauche" /></Field>
                {o.ionizing && (o.modality === "scanner" ? (
                  <div className="grid grid-cols-2 gap-2" data-dose-form>
                    <Field label="CTDIvol (mGy)"><Input name="ctdivol" inputMode="decimal" /></Field>
                    <Field label="PDL (mGy·cm) *"><Input name="dlp" inputMode="decimal" /></Field>
                  </div>
                ) : <Field label="PDS (Gy·cm²) *" hint="Radioprotection : produit dose × surface affiché par l'appareil."><Input name="dap" inputMode="decimal" /></Field>)}
                {(contrast !== "aucun" || ["scanner", "irm"].includes(o.modality)) && (
                  <fieldset className="flex flex-col gap-2 rounded-lg border border-line p-3" data-contrast-form>
                    <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" name="contrast_used" value="1" defaultChecked={contrast === "iode" || contrast === "gadolinium"} className="h-4 w-4" />Produit de contraste injecté</label>
                    <Field label="Produit"><Input name="contrast_product" placeholder={o.modality === "irm" ? "Gadotérate (Dotarem)" : "Iohexol 350 (Omnipaque)"} /></Field>
                    <div className="grid grid-cols-2 gap-2"><Field label="Dose"><Input name="contrast_dose" placeholder="80 ml" /></Field><Field label="N° de lot"><Input name="contrast_lot" /></Field></div>
                    <Field label="Justification si DFG < 30, pas de créatinine récente ou allergie"><Input name="contrast_override" placeholder="Urgence vitale, bénéfice supérieur au risque, hydratation" /></Field>
                    <p className="text-xs text-muted">DFG : {g?.egfr != null ? `${g.egfr} ml/min/1,73 m² (${g.measured_on})` : "inconnu"}. Metformine : à suspendre 48 h si DFG &lt; 30.</p>
                  </fieldset>
                )}
                <Field label="Lien vers les images (PACS)"><Input name="pacs_url" type="url" placeholder="https://…" /></Field>
                <Submit>Examen réalisé</Submit>
              </form>
            </Card>
          )}
          {xray && (acq || (tech && ["realisee", "validee"].includes(o.status))) && (
            <Card title="Clichés et rejets">
              {acq && (
                <div className="mb-3 text-sm" data-cliches={acq.rejected_count}>
                  <p>{acq.images_count} cliché(s) dont <b>{acq.rejected_count} rejeté(s)</b>{acq.kv ? ` · ${acq.kv} kV` : ""}{acq.mas ? ` · ${acq.mas} mAs` : ""}</p>
                  {acq.reject_reasons.length > 0 && <p className="text-xs">Motif : {(acq.reject_reasons as string[]).map((r) => REJECT_REASON[r]).join(", ")}</p>}
                  <p className="text-xs text-muted">{who(acq.technician)} · {dateTimeFr(acq.recorded_at)}</p>
                </div>
              )}
              {tech && ["realisee", "validee"].includes(o.status) && (
                <form action={saveAcquisition.bind(null, id)} className="flex flex-col gap-2" data-cliches-form>
                  <div className="grid grid-cols-2 gap-2">
                    <Field label="Clichés réalisés *"><Input name="images_count" type="number" min={1} defaultValue={acq?.images_count ?? ""} required /></Field>
                    <Field label="dont rejetés"><Input name="rejected_count" type="number" min={0} defaultValue={acq?.rejected_count ?? 0} /></Field>
                    <Field label="kV"><Input name="kv" inputMode="decimal" defaultValue={acq?.kv ?? ""} /></Field>
                    <Field label="mAs"><Input name="mas" inputMode="decimal" defaultValue={acq?.mas ?? ""} /></Field>
                  </div>
                  <fieldset className="text-xs"><legend className="mb-1 font-semibold">Motif du rejet</legend>
                    <div className="grid grid-cols-2 gap-1">{Object.entries(REJECT_REASON).map(([k, v]) => <label key={k} className="flex items-center gap-1"><input type="checkbox" name="reasons" value={k} defaultChecked={(acq?.reject_reasons as string[] | undefined)?.includes(k)} />{v}</label>)}</div>
                  </fieldset>
                  <div><Submit variant="secondary">{acq ? "Mettre à jour" : "Enregistrer les clichés"}</Submit></div>
                </form>
              )}
            </Card>
          )}
          <Card title="Antériorités">
            {prior.length === 0 ? <p className="text-sm text-muted">Aucun examen antérieur comparable validé.</p> : (
              <ul className="flex flex-col gap-2 text-sm" data-anteriorites>
                {prior.map((x) => (
                  <li key={x.id} className="border-b border-line pb-2 last:border-0">
                    <Link className="font-semibold text-primary" href={`/imagerie/${x.id}`}>{x.exam_name}</Link> <span className="text-xs text-muted">· {dateTimeFr(x.validated_at)}</span>
                    {x.conclusion && <p className="line-clamp-2 text-xs">{x.conclusion}</p>}
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-2 text-xs text-muted">Même modalité ou même région, comptes rendus validés.</p>
          </Card>
          {o.contrast_used && !o.contrast_reaction && can(staff, ["admin", "medecin", "imagerie", "infirmier"]) && (
            <Card title="Réaction au produit de contraste">
              <form action={recordReaction.bind(null, id)} className="flex flex-col gap-2">
                <Field label="Signes, grade et traitement"><Textarea name="reaction" rows={2} placeholder="Urticaire diffuse 10 min après injection, grade 1, antihistaminique" /></Field>
                <Submit variant="ghost">Déclarer la réaction</Submit>
              </form>
              <p className="mt-2 text-xs text-muted">La réaction est ajoutée aux allergies du patient.</p>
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
