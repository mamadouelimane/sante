import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, Field, Input, LinkButton, Notice, PageHeader, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { logAccess } from "@/lib/refs";
import { dateTimeFr, fullName } from "@/lib/format";
import { ANESTHESIA, CHECKLIST, SURGERY_STATUS, type Phase } from "@/lib/checklist";
import { checkPhase, setSurgeryPrice, setSurgeryStatus } from "../actions";
import { addImplant, cancelSurgery, saveCounts, saveEras, signConsent, stamp, startEras } from "../safety-actions";
import { CANCEL_CATEGORY, COUNT_ITEMS, SIDE, apgarReading } from "@/lib/theatre";
import { STEPS, stepIndex } from "@/lib/theatre-steps";
import { Select, Table, Td } from "@/components/ui";

export const metadata = { title: "Intervention" };
const OK: Record<string, string> = { consentement: "Consentement signé et site opératoire vérifié.", comptage: "Comptage enregistré.", ecart: "Comptage enregistré : ÉCART à rechercher et résoudre avant la fin.",
  implant: "Implant tracé (lot et série).", heure: "Heure enregistrée.", eras: "Parcours ERAS mis à jour.", tarif: "Tarif de l'intervention enregistré.", programmee: "Intervention programmée.", check: "Étape de la check-list validée.", en_cours: "Intervention démarrée.", terminee: "Intervention terminée, compte rendu enregistré.", annulee: "Intervention annulée." };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const staff = await requireRole(["admin", "medecin", "infirmier", "direction"]);
  const supabase = await createClient();
  const { data: blocActs } = await supabase.from("billable_acts").select("id, label, price").eq("category", "bloc").eq("active", true).order("price");
  const { data: s } = await supabase.from("surgeries").select("*, theatre:theatres(name), patient:patients(id, first_name, last_name, file_number, allergies, blood_group), surgeon:profiles!surgeries_surgeon_id_fkey(full_name)").eq("id", id).maybeSingle();
  if (!s) notFound();
  const p = s.patient as { id: string; first_name: string; last_name: string; file_number: string; allergies: string[]; blood_group: string | null };
  await logAccess(p.id, "bloc", id);
  const cl = (s.checklist ?? {}) as Record<string, { done?: boolean; by?: string; at?: string }>;
  const order: Phase[] = ["sign_in", "time_out", "sign_out"];
  const live = s.status === "programmee" || s.status === "en_cours";
  const [{ data: consent }, { data: counts }, { data: implants }, { data: sets }, { data: eras }, { data: pathways }, { data: card }, { data: apgar }, { data: ssi }] = await Promise.all([
    supabase.from("surgical_consents").select("signer_name, relationship, risks_explained, signed_at, witness, who:profiles(full_name)").eq("surgery_id", id).maybeSingle(),
    supabase.from("surgical_counts").select("item, initial, added, final, resolution").eq("surgery_id", id),
    supabase.from("surgery_implants").select("id, description, manufacturer, gtin, lot, serial, expiry, site").eq("surgery_id", id).order("implanted_at"),
    supabase.from("steril_uses").select("id, used_at, set:steril_sets(code, name), cycle:steril_cycles(number)").eq("surgery_id", id),
    supabase.from("surgery_eras").select("items, pathway:eras_pathways(name, items)").eq("surgery_id", id).maybeSingle(),
    supabase.from("eras_pathways").select("id, name").eq("active", true).order("name"),
    s.surgeon_id ? supabase.from("preference_cards").select("procedure, positioning, instruments, consumables, implants, notes").eq("surgeon_id", s.surgeon_id).ilike("procedure", `%${s.procedure.split(" ")[0]}%`).limit(1).maybeSingle() : Promise.resolve({ data: null }),
    supabase.rpc("surgical_apgar", { p_surgery: id }),
    supabase.from("ssi_followups").select("due_on, contacted_on, infection, depth").eq("surgery_id", id).maybeSingle(),
  ]);
  const cnt = new Map((counts ?? []).map((c) => [c.item, c]));
  const gaps = (counts ?? []).filter((c) => c.final !== null && c.final !== c.initial + c.added && !c.resolution);
  const er = eras as unknown as { items: Record<string, boolean>; pathway: { name: string; items: string[] } } | null;
  const ap = typeof apgar === "number" ? apgar : null;
  const canDo = (ph: Phase) => live && !cl[ph]?.done && (ph === "sign_in" || cl[order[order.indexOf(ph) - 1]]?.done) && (ph !== "sign_out" || s.status === "en_cours");

  return (
    <>
      <PageHeader title={`Intervention n° ${s.number} — ${s.procedure}`} subtitle={`${fullName(p)} · ${p.file_number} · ${(s.theatre as { name: string }).name} · ${dateTimeFr(s.scheduled_at)} · ${s.duration_min} min`}
        actions={<><Badge tone={SURGERY_STATUS[s.status].tone}>{SURGERY_STATUS[s.status].label}</Badge>{s.status === "terminee" && <LinkButton variant="secondary" href={`/bloc/${id}/compte-rendu`}>Imprimer le compte rendu</LinkButton>}<LinkButton variant="secondary" href={`/bloc/${id}/anesthesie`}>Anesthésie</LinkButton><LinkButton variant="secondary" href="/bloc">Programme</LinkButton></>} />
      {sp.ok && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      {(p.allergies ?? []).length > 0 && <Notice tone="danger"><b>Allergies :</b> {p.allergies.join(", ")}</Notice>}
      <p className="mb-4 text-sm text-muted">Chirurgien : {(s.surgeon as { full_name: string } | null)?.full_name ?? "—"} · Anesthésiste : {s.anesthetist ?? "—"} · {s.anesthesia ? ANESTHESIA[s.anesthesia] : "anesthésie non précisée"}{s.asa ? ` · ASA ${s.asa}` : ""}{p.blood_group ? ` · groupe ${p.blood_group}` : ""}{s.urgency === "urgente" ? " · URGENCE" : ""}</p>

      {card && <Notice tone="info"><b>Fiche de préférences du chirurgien ({card.procedure}) :</b> {[card.positioning && `installation : ${card.positioning}`, card.instruments && `instruments : ${card.instruments}`, card.consumables && `consommables : ${card.consumables.replace(/\n/g, ", ")}`, card.implants && `implants : ${card.implants}`].filter(Boolean).join(" · ")}</Notice>}
      <div className="mb-6 grid gap-4 lg:grid-cols-2">
        <Card title="Consentement éclairé et site opératoire">
          {consent ? (
            <div className="text-sm" data-consent="signe"><Badge tone="ok">Signé</Badge> par {consent.signer_name} ({consent.relationship}) le {dateTimeFr(consent.signed_at)}{(consent.who as unknown as { full_name: string } | null) ? ` · expliqué par ${(consent.who as unknown as { full_name: string }).full_name}` : ""}
              <p className="mt-1 text-xs text-muted">Risques expliqués : {consent.risks_explained}</p>
              <p className="text-xs">Côté : {s.side ? SIDE[s.side] : "—"} · site {s.site_marked ? "marqué" : "non marqué"}</p></div>
          ) : s.status === "programmee" && ["admin", "medecin"].includes(staff.role) ? (
            <form action={signConsent.bind(null, id)} className="grid gap-2 sm:grid-cols-2" data-consent-form>
              <Field label="Signé par"><Input name="signer_name" required defaultValue={fullName(p)} /></Field>
              <Field label="Qualité"><Select name="relationship" defaultValue="patient"><option value="patient">Le patient</option><option value="parent">Parent</option><option value="tuteur">Tuteur</option><option value="representant">Personne de confiance</option></Select></Field>
              <Field label="Risques et bénéfices expliqués" className="sm:col-span-2"><Textarea name="risks" rows={2} required placeholder="Infection, saignement, récidive, risques anesthésiques…" /></Field>
              <Field label="Alternatives présentées"><Input name="alternatives" /></Field>
              <Field label="Interprète (langue)"><Input name="interpreter" placeholder="wolof, pulaar…" /></Field>
              <Field label="Témoin"><Input name="witness" /></Field>
              <Field label="Côté opéré"><Select name="side" defaultValue="">{[<option key="" value="">—</option>, ...Object.entries(SIDE).map(([k, v]) => <option key={k} value={k}>{v}</option>)]}</Select></Field>
              <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" name="site_marked" value="1" /> Site opératoire marqué sur le patient, en sa présence</label>
              <div className="sm:col-span-2"><Submit variant="secondary">Enregistrer le consentement signé</Submit></div>
            </form>
          ) : <p className="text-sm text-muted">{s.urgency === "urgente" ? "Urgence : consentement recueilli si possible." : "Non recueilli."}</p>}
        </Card>
        <Card title="Temps opératoires">
          {s.tracking_code && <p className="mb-2 text-sm" data-tracking>Code de suivi à remettre à la famille : <b className="font-mono text-base tracking-widest">{s.tracking_code}</b> <span className="text-xs text-muted">(écran des familles, sans nom)</span></p>}
          <ul className="grid grid-cols-2 gap-2 text-sm" data-times>
            {STEPS.map(([k, l], j) => (
              <li key={k} className="flex items-center gap-2">{l} : {s[k] ? <b>{dateTimeFr(s[k])}</b> : k === "pacu_out_at" && s.pacu_in_at ? <Link className="text-xs text-primary" href="/bloc/sspi">depuis la SSPI</Link> : k !== "pacu_out_at" && (live || k.startsWith("pacu")) && s.status !== "annulee" && j > stepIndex(s) ? <form action={stamp.bind(null, id, k, undefined)}><Submit variant="ghost" className="h-7 px-2 py-0 text-xs">Maintenant</Submit></form> : "—"}</li>))}
          </ul>
          {ap !== null && <p className="mt-3 text-sm" data-apgar={ap}>Score d&apos;Apgar chirurgical : <Badge tone={apgarReading(ap)!.tone}>{ap}/10</Badge> <span className="text-xs text-muted">{apgarReading(ap)!.text}</span></p>}
          {ssi && <p className="mt-2 text-xs" data-ssi>Surveillance de l&apos;infection du site opératoire prévue le {dateTimeFr(ssi.due_on)}{ssi.contacted_on ? ` · faite : ${ssi.infection ? `infection ${ssi.depth}` : "pas d'infection"}` : ""}</p>}
        </Card>
      </div>

      <div className="mb-6 grid gap-4 lg:grid-cols-3">
        {order.map((ph, k) => (
          <Card key={ph} title={`${k + 1}. ${CHECKLIST[ph].label}`}>
            {cl[ph]?.done ? (
              <p className="text-sm"><Badge tone="ok">Validé</Badge> par {cl[ph].by} à {dateTimeFr(cl[ph].at!)}</p>
            ) : canDo(ph) ? (
              <form action={checkPhase.bind(null, id, ph)} data-phase={ph} className="flex flex-col gap-2 text-sm">
                {CHECKLIST[ph].items.map((it, i) => <label key={i} className="flex items-start gap-2"><input type="checkbox" name={`item_${i}`} value="1" className="mt-1" /> {it}</label>)}
                <Input name="note" placeholder="Remarque (facultatif)" />
                <Submit variant="secondary">Valider cette étape</Submit>
              </form>
            ) : <p className="text-sm text-muted">{live ? "En attente de l'étape précédente." : "—"}</p>}
          </Card>
        ))}
      </div>

      {(s.status === "en_cours" || s.status === "terminee") && (
        <Card title="Comptage des compresses, aiguilles et instruments" className="mb-6">
          {gaps.length > 0 && <Notice tone="danger"><span data-count-gap>ÉCART DE COMPTAGE : {gaps.map((g) => g.item).join(", ")}. Recherche obligatoire (champ, plaie, sol, radiographie) avant la fin de l&apos;intervention.</span></Notice>}
          <form action={saveCounts.bind(null, id)} id="comptage" data-counts>
            <Table head={["Élément", "Initial", "Ajouts", "Final", "Résolution de l'écart"]}>
              {COUNT_ITEMS.map(([k, l]) => { const c = cnt.get(k); const off = c && c.final !== null && c.final !== c.initial + c.added; return (
                <tr key={k} className={off ? "bg-danger-soft/40" : ""}><Td>{l}</Td>
                  <Td><Input name={`${k}_initial`} inputMode="numeric" defaultValue={c?.initial ?? ""} className="w-20" disabled={s.status === "terminee"} aria-label={`${l} initial`} /></Td>
                  <Td><Input name={`${k}_added`} inputMode="numeric" defaultValue={c?.added ?? ""} className="w-20" disabled={s.status === "terminee"} aria-label={`${l} ajouts`} /></Td>
                  <Td><Input name={`${k}_final`} inputMode="numeric" defaultValue={c?.final ?? ""} className="w-20" disabled={s.status === "terminee"} aria-label={`${l} final`} /></Td>
                  <Td><Input name={`${k}_resolution`} defaultValue={c?.resolution ?? ""} disabled={s.status === "terminee"} aria-label={`${l} résolution`} /></Td></tr>); })}
            </Table>
            {s.status !== "terminee" && <div className="mt-2"><Submit variant="secondary">Enregistrer le comptage</Submit></div>}
          </form>
        </Card>)}
      {s.status === "programmee" && (
        <div className="grid gap-4 md:grid-cols-2">
          <Card title="Démarrer"><form action={setSurgeryStatus.bind(null, id, "en_cours")}><Submit>Patient en salle : démarrer l&apos;intervention</Submit></form></Card>
          <Card title="Annuler"><form action={cancelSurgery.bind(null, id)} className="flex flex-wrap gap-2" data-cancel><Select name="category" defaultValue="patient" className="w-auto" aria-label="Cause">{Object.entries(CANCEL_CATEGORY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select><Input name="reason" placeholder="Motif d'annulation" className="flex-1" /><Submit variant="ghost">Annuler</Submit></form></Card>
        </div>
      )}
      {s.status === "programmee" && (
        <Card title="Comptage initial" className="mt-4"><p className="mb-2 text-sm text-muted">Le comptage initial se fait avant l&apos;incision ; il sera complété en fin d&apos;intervention.</p>
          <form action={saveCounts.bind(null, id)} className="flex flex-wrap items-end gap-2" data-counts-initial>{COUNT_ITEMS.map(([k, l]) => <Field key={k} label={l}><Input name={`${k}_initial`} inputMode="numeric" className="w-24" defaultValue={cnt.get(k)?.initial ?? ""} /></Field>)}<Submit variant="secondary">Enregistrer</Submit></form>
        </Card>)}
      {s.status === "en_cours" && (
        <Card title="Compte rendu opératoire">
          <form action={setSurgeryStatus.bind(null, id, "terminee")} className="flex flex-col gap-3">
            <Field label="Compte rendu (voie d'abord, constatations, geste, fermeture)"><Textarea name="report" className="min-h-40" /></Field>
            <Field label="Complications per-opératoires"><Input name="complications" placeholder="Aucune" /></Field>
            <Submit>Terminer l&apos;intervention</Submit>
          </form>
        </Card>
      )}
      {s.status === "terminee" && (
        <Card title="Compte rendu opératoire">
          <p className="mb-2 text-sm text-muted">Début {dateTimeFr(s.started_at)} · fin {dateTimeFr(s.ended_at)}</p>
          <p className="whitespace-pre-wrap text-sm">{s.report}</p>
          {s.complications && <p className="mt-2 text-sm"><b>Complications :</b> {s.complications}</p>}
        </Card>
      )}
      {s.status === "annulee" && <Notice tone="warn">Annulée : {s.cancel_reason}</Notice>}
      {s.status !== "annulee" && (
        <div className="my-6 grid gap-4 lg:grid-cols-2">
          <Card title="Implants posés">
            <Table head={["Implant", "Lot / série", "Péremption"]} empty="Aucun implant.">
              {(implants ?? []).map((m) => <tr key={m.id} data-implant><Td className="text-sm">{m.description}{m.manufacturer ? ` · ${m.manufacturer}` : ""}{m.site ? ` · ${m.site}` : ""}</Td><Td className="font-mono text-xs">{m.lot ?? "—"} / {m.serial ?? "—"}{m.gtin && <div>GTIN {m.gtin}</div>}</Td><Td className="text-sm">{m.expiry ?? "—"}</Td></tr>)}
            </Table>
            {live && (
              <form action={addImplant.bind(null, id, p.id)} className="mt-3 grid gap-2 sm:grid-cols-2" data-implant-form>
                <Field label="Scanner l'étiquette (GS1)" className="sm:col-span-2"><Input name="gs1" placeholder="(01)…(17)…(10)…(21)…" /></Field>
                <Field label="Description"><Input name="description" required placeholder="Plaque de vissage 6 trous" /></Field>
                <Field label="Fabricant"><Input name="manufacturer" /></Field>
                <Field label="Lot (si pas de scan)"><Input name="lot" /></Field><Field label="Série"><Input name="serial" /></Field>
                <Field label="Site"><Input name="site" /></Field>
                <div className="self-end"><Submit variant="secondary">Tracer l&apos;implant</Submit></div>
              </form>)}
          </Card>
          <div className="flex flex-col gap-4">
            <Card title="Plateaux stériles utilisés"><ul className="text-sm" data-sets>{((sets ?? []) as unknown as { id: string; set: { code: string; name: string } | null; cycle: { number: string } | null }[]).map((u) => <li key={u.id}>{u.set?.code} · {u.set?.name} <span className="text-xs text-muted">(cycle {u.cycle?.number ?? "—"})</span></li>)}</ul>
              {(sets ?? []).length === 0 && <p className="text-sm text-muted">Aucun plateau rattaché (scan au module Stérilisation).</p>}</Card>
            <Card title="Parcours de récupération rapide (ERAS)">
              <div id="eras" />
              {er ? (
                <form action={saveEras.bind(null, id, er.pathway.items)} className="flex flex-col gap-1 text-sm" data-eras>
                  <p className="mb-1 font-medium">{er.pathway.name} · <span data-eras-score>{Object.values(er.items).filter(Boolean).length}/{er.pathway.items.length}</span> items</p>
                  {er.pathway.items.map((it, i) => <label key={i} className="flex items-start gap-2"><input type="checkbox" name={`e_${i}`} value="1" defaultChecked={!!er.items[it]} className="mt-1" /> {it}</label>)}
                  <div className="mt-2"><Submit variant="secondary">Enregistrer</Submit></div>
                </form>
              ) : (
                <form action={startEras.bind(null, id)} className="flex gap-2" data-eras-start><Select name="pathway_id" defaultValue="" aria-label="Parcours">{[<option key="" value="">—</option>, ...(pathways ?? []).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)]}</Select><Submit variant="secondary">Suivre ce parcours</Submit></form>)}
            </Card>
          </div>
        </div>)}
      {s.status !== "annulee" && (
        <Card title="Tarif de l'intervention">
          <p className="mb-2 text-sm" data-tarif>{s.price != null ? `${Number(s.price).toLocaleString("fr-FR")} FCFA — repris à la facturation une fois l'intervention terminée.` : "Aucun tarif : l'intervention ne sera pas facturée tant qu'il n'est pas fixé."}</p>
          {["admin", "medecin"].includes(staff.role) && (
            <form action={setSurgeryPrice.bind(null, id)} className="flex flex-wrap items-end gap-2" data-form-tarif>
              <Field label="Acte du catalogue"><select name="act" defaultValue={s.act_id ?? ""} className="rounded-lg border border-line px-3 py-2 text-sm">{[<option key="" value="">—</option>, ...(blocActs ?? []).map((a) => <option key={a.id} value={a.id}>{a.label} ({a.price.toLocaleString("fr-FR")} FCFA)</option>)]}</select></Field>
              <Field label="Prix ajusté (FCFA)"><Input name="price" inputMode="numeric" defaultValue={s.price ?? ""} /></Field>
              <Submit variant="secondary" pendingText="…">Enregistrer</Submit>
            </form>
          )}
        </Card>
      )}
    </>
  );
}
