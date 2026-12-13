import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, Field, LinkButton, Notice, PageHeader, Textarea, cx } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr, fullName } from "@/lib/format";
import { sendReferral } from "../sous-traitance/actions";
import { LAB_STATUS } from "@/lib/labels";
import { critical, flag, paramsOf, range } from "@/lib/lab";
import { BILLING, LAB_ROLES } from "@/lib/types";
import { acknowledgeCriticalResult, addTest, cancelOrder, criticalCall, markCollected, retryCriticalResult, saveResults, setUrgency, specimenStep } from "../actions";
import { REJECTION, SPECIMEN_STATUS, TUBE } from "@/lib/lab-quality";
import { Input, Select } from "@/components/ui";

const OK: Record<string, string> = { enregistre: "Résultats enregistrés.", valide: "Résultats validés. Le compte-rendu peut être imprimé.", technique: "Validation technique enregistrée : en attente de la validation biologique.",
  auto: "Résultats validés automatiquement (toutes les valeurs normales, sans écart avec l'antérieur).", tube_preleve: "Prélèvement tracé.", tube_recu: "Tube réceptionné.",
  retour_sous_traitance: "Résultat du laboratoire de référence reçu : saisissez-le ci-dessous puis validez.", tube_rejete: "Tube refusé : un nouveau prélèvement est demandé et le service est prévenu.", tube_conserve: "Tube rangé en conservation.", tube_detruit: "Tube éliminé.",
  relance: "Nouvelle tentative à effectuer.",
  accuse: "Prise de connaissance enregistrée.",
  appel: "Transmission de la valeur critique tracée.", ajout_meme_tube: "Examen ajouté sur le tube déjà reçu.", ajout_nouveau_tube: "Examen ajouté : un nouveau tube est à prélever.", urgence: "Demande mise à jour." };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(LAB_ROLES);
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: o } = await supabase.from("lab_orders")
    .select("id, status, created_at, doctor_id, patient:patients(id, first_name, last_name, file_number), doctor:profiles(full_name), items:lab_order_items(id, test_id, test_name, parameters, price)")
    .eq("id", id).maybeSingle();
  if (!o) notFound();
  const { data: res } = await supabase.from("lab_results").select("results, comment, validated_at, validator:profiles!lab_results_validated_by_fkey(full_name)").eq("order_id", id).maybeSingle();
  await supabase.rpc("lab_escalate_critical");
  const [{ data: tubes }, { data: vals }, { data: calls }, { data: catalog }, { data: ord }] = await Promise.all([
    supabase.from("lab_specimens").select("id, barcode, tube, items, status, collected_at, received_at, rejection_reason, rejection_note, storage_location").eq("order_id", id).order("created_at"),
    supabase.from("lab_result_values").select("item_id, parameter, ref_low, ref_high, flag, critical, delta_prev, delta_flag, status, tech_at, bio_at").eq("order_id", id),
    supabase.from("lab_critical_calls").select("id, detail, detected_at, status, called_at, recipient, recipient_role, read_back, note, escalated_at, acknowledged_at, retry_call_id").eq("order_id", id).order("detected_at"),
    supabase.from("lab_tests").select("id, name").eq("active", true).order("name"),
    supabase.from("lab_orders").select("urgency, pregnant").eq("id", id).single(),
  ]);
  const [{ data: partners }, { data: referrals }] = await Promise.all([
    supabase.from("lab_partners").select("id, name, tat_days").eq("active", true).order("name"),
    supabase.from("lab_referrals").select("id, bordereau, status, expected_at, item_ids, partner:lab_partners(name)").eq("order_id", id).order("sent_at"),
  ]);
  const valOf = (item: string, p: string) => (vals ?? []).find((v) => v.item_id === item && v.parameter === p);
  const techDone = (vals ?? []).length > 0 && (vals ?? []).every((v) => v.status !== "saisi");
  const patient = o.patient as unknown as { id: string; first_name: string; last_name: string; file_number: string };
  const items = o.items as unknown as { id: string; test_id: string | null; test_name: string; parameters: unknown; price: number }[];
  const testIds = [...new Set(items.map((i) => i.test_id).filter((x): x is string => !!x))];
  const { data: qc } = testIds.length && o.status !== "validee" && o.status !== "annulee" ? await supabase.rpc("lab_qc_today", { p_tests: testIds }) : { data: [] };
  const qcBad = ((qc ?? []) as { test_id: string; status: string; detail: string | null }[]).filter((q) => q.status === "rejete" || q.status === "aucun");
  const qcName = (tid: string) => items.find((i) => i.test_id === tid)?.test_name;
  const results = (res?.results ?? {}) as Record<string, Record<string, string>>;
  const canEnter = ["admin", "labo"].includes(staff.role) && o.status !== "annulee";
  const locked = o.status === "validee";
  const save = saveResults.bind(null, id);

  return (
    <>
      <PageHeader title={`Examens — ${fullName(patient)}`}
        subtitle={`${patient.file_number} · demandé le ${dateTimeFr(o.created_at)} par ${(o.doctor as unknown as { full_name: string } | null)?.full_name ?? "—"}`}
        actions={<>
          <Badge tone={LAB_STATUS[o.status]?.tone}>{LAB_STATUS[o.status]?.label}</Badge>
          <LinkButton variant="secondary" href={`/labo/${id}/etiquettes`}>Étiquettes des tubes</LinkButton>
          {o.status === "demandee" && <form action={markCollected.bind(null, id)}><Submit variant="secondary" pendingText="…">Prélèvement fait</Submit></form>}
          {(o.status === "validee" || o.status === "resultats") && <LinkButton variant="secondary" href={`/labo/${id}/imprimer`}>Compte-rendu</LinkButton>}
          {can(staff, BILLING) && <LinkButton variant="secondary" href={`/factures/nouvelle?patient=${patient.id}&labo=${id}`}>Facturer</LinkButton>}
        </>} />
      {sp.ok && OK[sp.ok] && <Notice tone="ok"><span data-ok={sp.ok}>{OK[sp.ok]}</span></Notice>}
      {sp.reflexe && <Notice tone="info"><span data-reflexe>Examen réflexe ajouté selon les règles du laboratoire : {sp.reflexe}.</span></Notice>}
      {(calls ?? []).filter((c) => c.status === "a_appeler").map((c) => (
        <div key={c.id} className="mb-4 rounded-xl border-2 border-danger bg-danger-soft/40 p-3" data-critical-call>
          <p className="text-sm font-semibold text-danger">VALEUR CRITIQUE À TRANSMETTRE PAR TÉLÉPHONE : {c.detail}</p>
          <p className="text-xs text-muted">Détectée le {dateTimeFr(c.detected_at)}{c.escalated_at ? " · non transmise après 30 min : médecins de garde prévenus" : " · à transmettre dans les 30 minutes"}</p>
          {canEnter && (
            <form action={criticalCall.bind(null, id, c.id, "appele")} className="mt-2 flex flex-wrap items-end gap-2">
              <Field label="Personne prévenue"><Input name="recipient" placeholder="Dr Ndiaye" /></Field>
              <Field label="Fonction"><Input name="role" placeholder="médecin, infirmier…" /></Field>
              <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" name="read_back" value="1" /> A relu le résultat à voix haute</label>
              <Submit className="h-10">Transmis</Submit>
              <Input name="note" placeholder="Tentatives (si injoignable)" className="w-56" aria-label="Tentatives" />
              <Submit variant="ghost" className="h-10" formAction={criticalCall.bind(null, id, c.id, "injoignable")}>Injoignable</Submit>
            </form>)}
        </div>))}
      {(calls ?? []).filter((c) => c.status !== "a_appeler").map((c) => <Notice key={c.id} tone="info"><span data-critical-done>Valeur critique {c.status === "appele" ? `transmise à ${c.recipient}${c.recipient_role ? ` (${c.recipient_role})` : ""}${c.read_back ? ", relue" : ""}` : "non transmise : prescripteur injoignable, médecins prévenus"} le {dateTimeFr(c.called_at!)}.</span></Notice>)}
      {canEnter && (calls ?? []).filter((c) => c.status === "injoignable" && !c.retry_call_id).map((c) => (
        <form key={c.id} action={retryCriticalResult.bind(null, id, c.id)} className="mb-4">
          <Submit variant="secondary">Relancer l’appel du {dateTimeFr(c.called_at!)}</Submit>
        </form>
      ))}
      {(calls ?? []).filter((c) => !c.retry_call_id).map((c) => c.acknowledged_at ? (
        <Notice key={c.id} tone="ok">
          Alerte du {dateTimeFr(c.detected_at)} : prise de connaissance du prescripteur le {dateTimeFr(c.acknowledged_at)}.
        </Notice>
      ) : can(staff, ["medecin"]) && o.doctor_id === staff.id && o.status !== "annulee" ? (
        <form key={c.id} action={acknowledgeCriticalResult.bind(null, id, c.id)} className="mb-4">
          <p className="mb-2 text-sm">Alerte du {dateTimeFr(c.detected_at)} : {c.detail}</p>
          <Submit variant="secondary">J’ai pris connaissance de cette alerte</Submit>
        </form>
      ) : null)}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      {qcBad.length > 0 && (
        <Notice tone={qcBad.some((q) => q.status === "rejete") ? "danger" : "warn"}>
          <span data-cq-bloquant>{qcBad.map((q) => `${qcName(q.test_id)} : ${q.status === "rejete" ? "contrôle qualité du jour REJETÉ" : "contrôle qualité du jour non passé"}${q.detail ? ` (${q.detail})` : ""}`).join(" · ")}.</span>{" "}
          <Link className="font-semibold text-primary" href="/labo/qualite">Contrôle qualité</Link>
        </Notice>
      )}
      {locked && <Notice tone="info">Résultats validés{res?.validated_at ? ` le ${dateTimeFr(res.validated_at)}` : ""}. Ils ne sont plus modifiables.</Notice>}

      <form action={save} className="flex flex-col gap-6">
        {items.map((it) => (
          <Card key={it.id} title={it.test_name}>
            <div className="responsive-table overflow-x-auto" tabIndex={0} role="region" aria-label={`Résultats · ${it.test_name}`}>
            <table className="w-full text-sm" data-no-stack>
              <thead className="text-left text-xs uppercase text-muted">
                <tr><th className="py-2">Paramètre</th><th>Résultat</th><th>Unité</th><th>Valeurs de référence</th><th>Antérieur</th></tr>
              </thead>
              <tbody className="divide-y divide-line">
                {paramsOf(it.parameters).map((p) => {
                  const val = results[it.id]?.[p.name] ?? "";
                  const sv = valOf(it.id, p.name);
                  const ref = sv && (sv.ref_low !== null || sv.ref_high !== null) ? { ...p, min: sv.ref_low ?? undefined, max: sv.ref_high ?? undefined } : p;
                  const fl = sv?.flag ? (sv.flag.startsWith("L") ? "bas" : sv.flag.startsWith("H") ? "haut" : null) : flag(val, p);
                  const cr = sv ? sv.critical : critical(val, p);
                  return (
                    <tr key={p.name}>
                      <td className="py-2 pr-3 font-medium">{p.name}</td>
                      <td className="py-2 pr-3">
                        {canEnter && !locked ? (
                          <input name={`r__${it.id}__${p.name}`} defaultValue={val}
                            className={cx("w-36 rounded-lg border px-2 py-1", fl ? "border-danger bg-danger-soft font-bold text-danger" : "border-line")} />
                        ) : (
                          <span className={cx(fl && "font-bold text-danger")}>{val || "—"}</span>
                        )}
                        {fl && <span className="ml-2 text-xs font-bold text-danger">{fl === "haut" ? "↑ élevé" : "↓ bas"}</span>}
                        {cr && <span className="ml-2"><Badge tone="danger">VALEUR CRITIQUE</Badge></span>}
                      </td>
                      <td className="py-2 pr-3 text-muted">{p.unit ?? ""}</td>
                      <td className="py-2 text-muted">{range(ref)}{sv && ref !== p && <span className="ml-1 text-xs">(âge et sexe)</span>}</td>
                      <td className="py-2 text-xs">{sv?.delta_prev !== null && sv?.delta_prev !== undefined ? <span data-delta={sv.delta_flag ? "ecart" : "ok"} className={sv.delta_flag ? "font-bold text-warn" : "text-muted"}>{String(sv.delta_prev).replace(".", ",")}{sv.delta_flag ? " · écart important : vérifier (erreur de tube ?)" : ""}</span> : ""}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            </div>
          </Card>
        ))}
        <Card title="Commentaire du biologiste">
          {canEnter && !locked ? <Field label=""><Textarea name="comment" defaultValue={res?.comment ?? ""} /></Field> : <p className="text-sm">{res?.comment ?? "—"}</p>}
        </Card>
        {canEnter && !locked && qcBad.some((q) => q.status === "rejete") && (
          <label className="flex items-start gap-2 rounded-lg border border-danger/30 bg-danger-soft p-3 text-sm">
            <input type="checkbox" name="qc_override" value="1" className="mt-1" />
            <span>Valider malgré le contrôle qualité rejeté (urgence vitale, examen refait sur un autre automate…). Le motif doit figurer dans le commentaire du biologiste ; la dérogation est tracée.</span>
          </label>
        )}
        {canEnter && !locked && (
          <div className="flex flex-wrap gap-3">
            <Submit name="validate" value="0" variant="secondary">Enregistrer</Submit>
            {!techDone && <Submit name="validate" value="tech" variant="secondary">Validation technique</Submit>}
            <Submit name="validate" value="1">Enregistrer et valider</Submit>
          </div>
        )}
        {!canEnter && o.status !== "validee" && <p className="text-sm text-muted">La saisie des résultats est réservée au laboratoire.</p>}
      </form>
      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <Card title="Tubes">
          <ul className="flex flex-col gap-2" data-tubes>{(tubes ?? []).map((t) => (
            <li key={t.id} className="rounded-lg border border-line p-2 text-sm" data-tube={t.barcode} data-tube-status={t.status}>
              <div className="flex flex-wrap items-center gap-2"><b className="font-mono">{t.barcode}</b><span>{TUBE[t.tube]}</span><Badge tone={SPECIMEN_STATUS[t.status].tone}>{SPECIMEN_STATUS[t.status].label}</Badge>
                <span className="text-xs text-muted">{items.filter((i) => (t.items as string[]).includes(i.id)).map((i) => i.test_name).join(", ")}</span></div>
              {t.rejection_reason && <p className="text-xs text-danger">Refusé : {REJECTION[t.rejection_reason]}{t.rejection_note ? ` · ${t.rejection_note}` : ""}</p>}
              {t.storage_location && <p className="text-xs text-muted">Conservé : {t.storage_location}</p>}
              {canEnter && (
                <div className="mt-1 flex flex-wrap gap-2">
                  {["a_prelever", "preleve"].includes(t.status) && <form action={specimenStep.bind(null, t.id, "recu", `/labo/${id}`)}><Submit variant="secondary" className="h-8 px-2 py-0 text-xs">Réceptionner</Submit></form>}
                  {["a_prelever", "preleve", "recu"].includes(t.status) && (
                    <form action={specimenStep.bind(null, t.id, "rejete", `/labo/${id}`)} className="flex gap-1" data-reject><Select name="reason" defaultValue="hemolyse" className="h-8 w-auto text-xs" aria-label="Motif">{Object.entries(REJECTION).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
                      <Submit variant="ghost" className="h-8 px-2 py-0 text-xs">Refuser</Submit></form>)}
                  {["recu", "analyse"].includes(t.status) && <form action={specimenStep.bind(null, t.id, "conserve", `/labo/${id}`)} className="flex gap-1"><Input name="location" placeholder="Réfrigérateur 2, portoir B" className="h-8 w-44 text-xs" aria-label="Emplacement" /><Submit variant="ghost" className="h-8 px-2 py-0 text-xs">Conserver</Submit></form>}
                </div>)}
            </li>))}</ul>
        </Card>
        <div className="flex flex-col gap-4">
          {o.status !== "annulee" && (
            <Card title="Ajouter un examen">
              <form action={addTest.bind(null, id)} className="flex gap-2" data-add-test><Select name="test_id" defaultValue="" aria-label="Examen"><option value="">—</option>{(catalog ?? []).filter((t) => !items.some((i) => i.test_id === t.id)).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select><Submit variant="secondary">Ajouter</Submit></form>
              <p className="mt-1 text-xs text-muted">Sur un tube reçu depuis moins de 24 h, l&apos;examen est fait sur le même tube.</p>
            </Card>)}
          {canEnter && o.status !== "validee" && (
            <section id="sous-traitance"><Card title="Sous-traitance">
              {((referrals ?? []) as unknown as { id: string; bordereau: string; status: string; expected_at: string; item_ids: string[]; partner: { name: string } | null }[]).map((r) => (
                <p key={r.id} className="mb-1 text-sm" data-order-referral={r.bordereau}><Link href={`/labo/sous-traitance/${r.id}`} className="font-mono">{r.bordereau}</Link> · {r.partner?.name} · {items.filter((i) => r.item_ids.includes(i.id)).map((i) => i.test_name).join(", ")} · {r.status === "envoye" ? `retour attendu le ${dateFr(r.expected_at)}` : r.status === "resultat_recu" ? "résultat reçu" : "annulé"}</p>))}
              {!(partners ?? []).length ? <p className="text-sm text-muted">Aucun laboratoire de référence : ajoutez-en dans <Link className="text-primary" href="/labo/sous-traitance">Sous-traitance</Link>.</p> : (
                <form action={sendReferral.bind(null, id)} className="flex flex-col gap-2" data-referral-form>
                  <Field label="Laboratoire de référence"><Select name="partner_id" required defaultValue=""><option value="" disabled>Choisir…</option>{(partners ?? []).map((p) => <option key={p.id} value={p.id}>{p.name} ({p.tat_days} j)</option>)}</Select></Field>
                  <fieldset><legend className="text-xs font-semibold text-muted">Analyses à envoyer</legend>
                    {items.map((i) => <label key={i.id} className="flex items-center gap-2 text-sm"><input type="checkbox" name="item" value={i.id} />{i.test_name}</label>)}</fieldset>
                  <Field label="Renseignements pour le laboratoire"><Input name="note" /></Field>
                  <Submit variant="secondary" pendingText="Envoi…">Envoyer et imprimer le bordereau</Submit>
                </form>)}
            </Card></section>)}
          {canEnter && o.status !== "validee" && o.status !== "annulee" && (
            <Card title="Priorité et contexte">
              <form action={setUrgency.bind(null, id)} className="flex flex-wrap items-end gap-3" data-urgency>
                <Field label="Priorité"><Select name="urgency" defaultValue={ord?.urgency ?? "routine"}><option value="routine">Routine</option><option value="urgent">Urgent (délai cible ÷ 4)</option></Select></Field>
                <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" name="pregnant" value="1" defaultChecked={ord?.pregnant} /> Patiente enceinte (valeurs de référence)</label>
                <Submit variant="ghost">Mettre à jour</Submit>
              </form>
            </Card>)}
          {o.status !== "validee" && o.status !== "annulee" && (
            <form action={cancelOrder.bind(null, id)}><Submit variant="ghost" pendingText="…">Annuler la demande</Submit></form>
          )}
        </div>
      </div>
      <p className="mt-6 text-sm"><Link className="text-primary" href="/labo">← Retour au laboratoire</Link></p>
    </>
  );
}
