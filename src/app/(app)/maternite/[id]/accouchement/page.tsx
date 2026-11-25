import { notFound } from "next/navigation";
import { Badge, Card, Field, Input, LinkButton, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr, fullName } from "@/lib/format";
import { BISHOP_ITEMS, CHECK_PAUSES, INDUCTION_METHOD, ONSET, PPH_SIGNS, PPH_STATUS, PPH_STEPS, PRESENTATION, ROBSON, bishopReading } from "@/lib/maternity-safety";
import { PregnancyNav } from "../../preg-nav";
import { csDecision, csSecond, pphClose, pphMeasure, pphStep, saveChecklist, saveInduction, setPreviousCs } from "../../safety-actions";

export const metadata = { title: "Accouchement sûr" };
export const dynamic = "force-dynamic";
const OK: Record<string, string> = { checklist: "Liste de contrôle enregistrée.", mesure_sang: "Mesure enregistrée.", geste: "Geste tracé.", hpp_close: "Protocole clos.",
  cesarienne: "Décision de césarienne enregistrée.", second_avis: "Second avis enregistré.", declenchement: "Déclenchement enregistré.", antecedents: "Antécédents mis à jour." };
const mins = (a: string, b: string) => Math.round((+new Date(b) - +new Date(a)) / 60e3);

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const { id } = await params; const sp = await searchParams;
  const staff = await requireRole(["admin", "medecin", "infirmier", "direction", "qualite"]);
  const write = can(staff, ["admin", "medecin", "infirmier"]), doctor = can(staff, ["admin", "medecin"]);
  const supabase = await createClient();
  const { data: g } = await supabase.from("pregnancies").select("id, status, gravida, para, previous_cs, patient:patients(first_name, last_name, file_number)").eq("id", id).maybeSingle();
  if (!g) notFound();
  const p = g.patient as unknown as { first_name: string; last_name: string; file_number: string };
  const [{ data: checks }, { data: del }, { data: cs }, { data: ind }] = await Promise.all([
    supabase.from("birth_checklists").select("pause, items, missing, note, done_at, who:profiles(full_name)").eq("pregnancy_id", id),
    supabase.from("deliveries").select("id, delivered_at, mode, labour_onset, presentation, ga_weeks, blood_loss_ml").eq("pregnancy_id", id).maybeSingle(),
    supabase.from("cs_decisions").select("id, category, indication, decided_at, decided_by, second_at, second_agree, second_note, who:profiles!cs_decisions_decided_by_fkey(full_name), second:profiles!cs_decisions_second_by_fkey(full_name)").eq("pregnancy_id", id).order("decided_at"),
    supabase.from("inductions").select("id, indication, bishop, method, started_at, outcome").eq("pregnancy_id", id).order("started_at"),
  ]);
  const [{ data: measures }, { data: bundle }, robson] = del ? await Promise.all([
    supabase.from("pph_measures").select("id, measured_at, minutes, volume_ml, signs").eq("delivery_id", del.id).order("measured_at"),
    supabase.from("pph_bundles").select("*").eq("delivery_id", del.id).maybeSingle(),
    supabase.rpc("robson_group", { p_delivery: del.id }),
  ]) : [{ data: [] }, { data: null }, { data: null }];
  const saved = new Map(((checks ?? []) as unknown as { pause: string; items: Record<string, boolean>; missing: number; note: string | null; done_at: string; who: { full_name: string } | null }[]).map((c) => [c.pause, c]));
  const b = bundle as Record<string, string | number | null> | null;
  const lastVol = (measures ?? []).at(-1)?.volume_ml ?? null;
  return (
    <>
      <PageHeader title={`Accouchement sûr — ${fullName(p)}`} subtitle={`${p.file_number} · G${g.gravida} P${g.para} · césariennes antérieures : ${g.previous_cs}`}
        actions={<LinkButton variant="secondary" href="/maternite">Toutes les grossesses</LinkButton>} />
      <PregnancyNav id={id} current="accouchement" />
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}

      {del && (
        <Card title="Hémorragie du post-partum : mesure au sac collecteur gradué" className="mb-6">
          <div className="mb-3 flex flex-wrap gap-2 text-sm">
            <Badge tone={lastVol === null ? "warn" : lastVol >= 500 ? "danger" : lastVol >= 300 ? "warn" : "ok"}>Perte mesurée : {lastVol ?? "aucune mesure"}{lastVol !== null ? " ml" : ""}</Badge>
            {typeof robson === "number" && <Badge tone="info" >Robson groupe {robson}</Badge>}
            <Badge>{ONSET[del.labour_onset]} · {PRESENTATION[del.presentation]}</Badge>
          </div>
          <div className="grid gap-6 lg:grid-cols-2">
            <div>
              <Table head={["Après la naissance", "Volume cumulé", "Signes"]} empty="Aucune mesure : lisez le sac à 15, 30 et 60 minutes.">
                {(measures ?? []).map((m) => <tr key={m.id} data-pph-measure><Td>{m.minutes} min</Td><Td className={m.volume_ml >= 500 ? "font-semibold text-danger" : ""}>{m.volume_ml} ml</Td><Td className="text-xs">{m.signs.join(", ") || "—"}</Td></tr>)}
              </Table>
              {write && !b?.closed_at && (
                <form action={pphMeasure.bind(null, id, del.id)} className="mt-3 grid gap-2 sm:grid-cols-3" data-pph-form>
                  <Field label="Minutes après la naissance"><Select name="minutes" defaultValue="15">{[15, 30, 45, 60, 90, 120].map((m) => <option key={m} value={m}>{m}</option>)}</Select></Field>
                  <Field label="Volume lu (ml)"><Input name="volume" inputMode="numeric" required /></Field>
                  <fieldset className="text-xs sm:col-span-3"><legend className="mb-1 text-sm font-medium">Signes cliniques</legend>
                    {PPH_SIGNS.map((s) => <label key={s} className="mr-3 inline-flex items-center gap-1"><input type="checkbox" name="signs" value={s} /> {s}</label>)}</fieldset>
                  <div className="sm:col-span-3"><Submit variant="secondary">Enregistrer la mesure</Submit></div>
                </form>)}
              <p className="mt-2 text-xs text-muted">Critères OMS 2023 : 500 ml, ou 300 ml avec un signe clinique, déclenchent le protocole MOTIVE et préviennent l&apos;équipe.</p>
            </div>
            <div data-pph-bundle={b ? String(b.status) : "aucun"}>
              {!b ? <p className="text-sm text-muted">Protocole non déclenché.</p> : (
                <>
                  <Notice tone={PPH_STATUS[String(b.status)].tone === "danger" ? "danger" : PPH_STATUS[String(b.status)].tone === "ok" ? "ok" : "warn"}>
                    <b>{PPH_STATUS[String(b.status)].label}</b> · déclenché le {dateTimeFr(String(b.triggered_at))} ({String(b.trigger_reason)})</Notice>
                  <ol className="mt-3 space-y-2">
                    {PPH_STEPS.map((s, i) => {
                      const at = b[s.col] as string | null;
                      return (
                        <li key={s.key} className="flex flex-wrap items-center gap-2 text-sm" data-pph-step={s.key}>
                          <span className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${at ? "bg-ok text-white" : "bg-line"}`}>{i + 1}</span>
                          <span className="font-medium">{s.label}</span>
                          {at ? <span className="text-xs text-muted">à {mins(String(b.triggered_at), at)} min{s.key === "oxytocic" && b.oxytocic_drug ? ` · ${b.oxytocic_drug}` : ""}{s.key === "exam" && b.exam_finding ? ` · ${b.exam_finding}` : ""}</span>
                            : write && b.status === "en_cours" && (
                              <form action={pphStep.bind(null, id, String(b.id), s.key)} className="flex gap-1">
                                {s.detail && <Input name="detail" placeholder={s.detail} className="h-8 w-56 text-xs" aria-label={s.detail} />}
                                <Submit className="h-8 px-3 py-0 text-xs">Fait</Submit>
                              </form>)}
                        </li>);
                    })}
                    <li className="flex flex-wrap items-center gap-2 text-sm" data-pph-step="escalade">
                      <span className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${b.escalated_at ? "bg-warn text-white" : "bg-line"}`}>E</span>
                      <span className="font-medium">Escalade si le saignement continue</span>
                      {b.escalated_at ? <span className="text-xs text-muted">à {mins(String(b.triggered_at), String(b.escalated_at))} min · {String(b.escalation)}</span>
                        : write && b.status === "en_cours" && <form action={pphStep.bind(null, id, String(b.id), "escalade")} className="flex gap-1"><Input name="detail" placeholder="Transfusion, bloc, ballon, transfert…" className="h-8 w-56 text-xs" aria-label="Escalade" /><Submit variant="secondary" className="h-8 px-3 py-0 text-xs">Tracer</Submit></form>}
                    </li>
                  </ol>
                  {write && b.status === "en_cours" && (
                    <form action={pphClose.bind(null, id, String(b.id))} className="mt-4 flex flex-wrap items-end gap-2 border-t border-line pt-3" data-pph-close>
                      <Field label="Issue"><Select name="status" defaultValue="controlee">{Object.entries(PPH_STATUS).filter(([k]) => k !== "en_cours").map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select></Field>
                      <Field label="Remarque" className="flex-1"><Input name="note" /></Field>
                      <Submit variant="secondary">Clore le protocole</Submit>
                    </form>)}
                  {b.closed_at && <p className="mt-3 text-sm text-muted">Clos le {dateTimeFr(String(b.closed_at))}{b.outcome_note ? ` : ${b.outcome_note}` : ""} · perte finale {b.final_loss_ml} ml.</p>}
                </>)}
            </div>
          </div>
        </Card>)}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-4">
          <h2 className="text-lg font-semibold">Liste de contrôle OMS pour un accouchement sûr</h2>
          {CHECK_PAUSES.map((c) => {
            const s = saved.get(c.key);
            return (
              <Card key={c.key} title={c.label} actions={s ? <Badge tone={s.missing ? "warn" : "ok"}>{s.missing ? `${s.missing} point(s) non fait(s)` : "Complète"}</Badge> : <Badge tone="neutral">À faire</Badge>}>
                <form action={saveChecklist.bind(null, id, c.key)} className="flex flex-col gap-1 text-sm" id={c.key} data-checklist={c.key}>
                  {c.items.map(([k, l]) => <label key={k} className="flex items-start gap-2"><input type="checkbox" name={`i_${k}`} value="1" defaultChecked={s?.items?.[k] ?? false} disabled={!write} className="mt-1" /> {l}</label>)}
                  {write && <div className="mt-2 flex flex-wrap items-end gap-2"><Input name="note" defaultValue={s?.note ?? ""} placeholder="Points non faits : pourquoi (non indiqué, rupture de stock…)" className="flex-1" aria-label="Remarque" /><Submit variant="secondary">Valider</Submit></div>}
                  {s && <p className="text-xs text-muted">Validée le {dateTimeFr(s.done_at)}{s.who ? ` par ${s.who.full_name}` : ""}.</p>}
                </form>
              </Card>);
          })}
        </div>
        <div className="flex flex-col gap-4">
          <Card title="Antécédents obstétricaux">
            <form action={setPreviousCs.bind(null, id)} className="flex items-end gap-2"><Field label="Césariennes antérieures"><Input name="previous_cs" type="number" min={0} max={10} defaultValue={g.previous_cs} /></Field>{write && <Submit variant="ghost">Mettre à jour</Submit>}</form>
            <p className="mt-2 text-xs text-muted">Utilisé pour la classification de Robson et le risque de rupture utérine.</p>
          </Card>
          {typeof robson === "number" && <Card title={`Classification de Robson : groupe ${robson}`}><p className="text-sm" data-robson={robson}>{ROBSON[robson]}</p></Card>}
          <Card title="Césarienne : décision et second avis">
            <ul className="mb-3 space-y-2 text-sm" data-cs>{((cs ?? []) as unknown as { id: string; category: string; indication: string; decided_at: string; decided_by: string; second_at: string | null; second_agree: boolean | null; second_note: string | null; who: { full_name: string } | null; second: { full_name: string } | null }[]).map((c) => (
              <li key={c.id} className="rounded-lg border border-line p-2" data-cs-decision={c.category}>
                <Badge tone={c.category === "urgente" ? "danger" : "info"}>{c.category === "urgente" ? "Urgente" : "Programmée"}</Badge> {c.indication}
                <div className="text-xs text-muted">{c.who?.full_name} · {dateTimeFr(c.decided_at)}</div>
                {c.category === "programmee" && (c.second_at ? <div className="text-xs">Second avis {c.second_agree ? "favorable" : "défavorable"} : {c.second?.full_name}{c.second_note ? ` · ${c.second_note}` : ""}</div>
                  : doctor && c.decided_by !== staff.id ? (
                    <form action={csSecond.bind(null, id, c.id, true)} className="mt-1 flex flex-wrap gap-1" data-cs-second><Input name="note" placeholder="Commentaire (obligatoire si désaccord)" className="h-8 flex-1 text-xs" aria-label="Commentaire" />
                      <Submit className="h-8 px-2 py-0 text-xs">D&apos;accord</Submit><Submit variant="ghost" className="h-8 px-2 py-0 text-xs" formAction={csSecond.bind(null, id, c.id, false)}>Pas d&apos;accord</Submit></form>)
                  : <div className="text-xs text-warn">En attente du second avis d&apos;un autre médecin.</div>)}
              </li>))}</ul>
            {doctor && g.status === "en_cours" && (
              <form action={csDecision.bind(null, id)} className="flex flex-col gap-2" data-cs-form>
                <Field label="Catégorie"><Select name="category" defaultValue="programmee"><option value="programmee">Programmée (second avis requis)</option><option value="urgente">Urgente</option></Select></Field>
                <Field label="Indication"><Input name="indication" required /></Field>
                <Submit variant="secondary">Enregistrer la décision</Submit>
              </form>)}
            <p className="mt-2 text-xs text-muted">Recommandation OMS : second avis structuré et obligatoire avant une césarienne programmée.</p>
          </Card>
          <Card title="Déclenchement du travail">
            <ul className="mb-3 space-y-1 text-sm">{(ind ?? []).map((i) => <li key={i.id} data-induction={i.bishop}>Bishop {i.bishop} · {INDUCTION_METHOD[i.method]} · {i.indication} <span className="text-xs text-muted">({dateTimeFr(i.started_at)})</span></li>)}</ul>
            {doctor && g.status === "en_cours" && (
              <form action={saveInduction.bind(null, id)} className="grid gap-2 sm:grid-cols-2" data-induction-form>
                {BISHOP_ITEMS.map((it) => <Field key={it.key} label={it.label}><Select name={it.key} defaultValue="0">{it.options.map((o, k) => <option key={k} value={k}>{o} ({k})</option>)}</Select></Field>)}
                <Field label="Méthode"><Select name="method" defaultValue="misoprostol">{Object.entries(INDUCTION_METHOD).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
                <Field label="Indication" className="sm:col-span-2"><Input name="indication" required placeholder="Terme dépassé, rupture prématurée, pré-éclampsie…" /></Field>
                <div className="sm:col-span-2"><Submit variant="secondary">Enregistrer le déclenchement</Submit></div>
              </form>)}
            {(ind ?? []).length > 0 && <p className="mt-2 text-xs text-muted">{bishopReading((ind ?? []).at(-1)!.bishop)}</p>}
          </Card>
        </div>
      </div>
    </>
  );
}
