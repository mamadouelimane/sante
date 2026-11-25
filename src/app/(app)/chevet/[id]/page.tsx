import Link from "next/link";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { Badge, Notice } from "@/components/ui";
import { Submit } from "@/components/submit";
import { WristbandScanner } from "@/components/wristband-scanner";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { logAccess } from "@/lib/refs";
import { days, fullName, timeFr } from "@/lib/format";
import { NEWS_LABEL, news2 } from "@/lib/news2";
import { CARE_KIND, SLOT_LABEL, type SlotState, dayStart, hhmm, slotAt, slotHours, slotState } from "@/lib/bedside";
import { checkIdentity, giveDose, logTask, planTask, quickNote, quickVitals, stopTask } from "../actions";
import { PEWS } from "@/lib/care-safety";

export const metadata = { title: "Chevet — patient" };
const OK: Record<string, string> = {
  identite: "Identité vérifiée (bracelet) pour 15 minutes.", dose: "Administration tracée.", constantes: "Constantes enregistrées.", transmission: "Transmission enregistrée.",
  soin: "Soin tracé.", soin_planifie: "Soin ajouté au plan de soins.", soin_arrete: "Soin arrêté.",
};
const inp = "w-full rounded-lg border border-line px-3 py-3 text-base";

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const { id } = await params;
  const sp = await searchParams;
  await requireRole(["admin", "medecin", "infirmier"]);
  const supabase = await createClient();
  const { data: a } = await supabase.from("admissions").select("id, status, admitted_at, diagnosis, ward_id, ward:wards(name), bed:beds(number), patient:patients(id, first_name, last_name, file_number, allergies, birth_date)").eq("id", id).maybeSingle();
  if (!a) notFound();
  const p = a.patient as unknown as { id: string; first_name: string; last_name: string; file_number: string; allergies: string[] };
  await logAccess(p.id, "chevet", id);
  const verified = (await cookies()).get(`gs_chevet_${id.replace(/-/g, "").slice(0, 16)}`)?.value === "1";
  const since = dayStart().toISOString();
  const [{ data: vit }, { data: items }, { data: admins }, { data: tasks }, { data: logs }] = await Promise.all([
    supabase.from("vitals").select("taken_at, sys, dia, hr, rr, spo2, o2, temp, consciousness, pain").eq("admission_id", id).order("taken_at", { ascending: false }).limit(1),
    supabase.from("prescription_items").select("id, dose, route, frequency, instructions, drug:drugs(dci, strength, high_risk, gtin), prescription:prescriptions!inner(admission_id, status)").eq("prescription.admission_id", id).neq("prescription.status", "annulee"),
    supabase.from("med_admins").select("prescription_item_id, slot_at, status, at").eq("admission_id", id).gte("at", since),
    supabase.from("care_tasks").select("id, kind, label, times").eq("admission_id", id).eq("active", true).order("created_at"),
    supabase.from("care_task_logs").select("task_id, slot_at, status, value").eq("admission_id", id).gte("slot_at", since),
  ]);
  const last = vit?.[0];
  const score = last ? news2(last) : null;
  type It = { id: string; dose: string; route: string; frequency: string; instructions: string | null; drug: { dci: string; strength: string | null; high_risk: boolean; gtin: string | null } };
  await supabase.rpc("escalate_overdue");
  const { data: openAlert } = await supabase.from("deterioration_alerts").select("id, source, score, level, due_at, status").eq("admission_id", id).neq("status", "close").order("triggered_at", { ascending: false }).limit(1).maybeSingle();
  const bd = (a.patient as unknown as { birth_date: string | null }).birth_date;
  const child = !!bd && (Date.now() - +new Date(bd)) / (365.25 * 864e5) < 16;
  const now = new Date();
  type Row = { it: It; slot: Date | null; state: SlotState; prn: boolean };
  const meds = ((items ?? []) as unknown as It[]).flatMap((it): Row[] => {
    const hours = slotHours(it.frequency);
    if (!hours.length) return [{ it, slot: null, state: "a_faire", prn: true }];
    return hours.map((h) => {
      const slot = slotAt(h);
      const done = (admins ?? []).find((m) => m.prescription_item_id === it.id && m.slot_at && new Date(m.slot_at).getTime() === slot.getTime());
      return { it, slot, state: slotState(slot, done, now), prn: false };
    });
  }).sort((x, y) => (x.slot?.getTime() ?? 9e15) - (y.slot?.getTime() ?? 9e15));
  const care = (tasks ?? []).flatMap((t) => (t.times as string[]).map((hm) => {
    const [h, m] = hm.split(":").map(Number);
    const slot = slotAt(h, m);
    const done = (logs ?? []).find((l) => l.task_id === t.id && new Date(l.slot_at).getTime() === slot.getTime());
    return { t, slot, done, state: slotState(slot, done, now) };
  })).sort((x, y) => x.slot.getTime() - y.slot.getTime());
  const open = a.status === "en_cours";
  const prnGiven = (itemId: string) => (admins ?? []).filter((m) => m.prescription_item_id === itemId && !m.slot_at && m.status === "donne").map((m) => timeFr(m.at));

  return (
    <div className="mx-auto max-w-xl pb-16" data-chevet-patient>
      <Link href={`/chevet?unite=${a.ward_id}`} className="text-sm text-primary">← Patients</Link>
      <div className="sticky top-0 z-10 -mx-2 mb-3 mt-2 rounded-xl border border-line bg-surface p-3 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0"><b className="block truncate text-lg">{fullName(p)}</b><span className="text-sm text-muted">{(a.ward as unknown as { name: string }).name} · lit {(a.bed as unknown as { number: string } | null)?.number ?? "—"} · J{days(a.admitted_at)} · {p.file_number}</span></div>
          {verified ? <Badge tone="ok">Identité vérifiée</Badge> : <Badge tone="warn">Identité à vérifier</Badge>}
        </div>
        {(p.allergies ?? []).length > 0 && <p className="mt-1 text-sm font-bold text-danger" data-allergie>Allergies : {p.allergies.join(", ")}</p>}
        {score && <p className="mt-1 text-sm"><Badge tone={NEWS_LABEL[score.risk].tone}>NEWS2 {score.score}</Badge> <span className="text-muted">{timeFr(last!.taken_at)} · {NEWS_LABEL[score.risk].action}</span></p>}
      </div>
      {sp.ok && <Notice tone={sp.risque === "eleve" || sp.risque === "moyen" ? "danger" : "ok"}>{OK[sp.ok] ?? "Enregistré."}{sp.news2 ? ` NEWS2 ${sp.news2}${sp.risque === "eleve" || sp.risque === "moyen" ? " : prévenez le médecin." : "."}` : ""}</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      {!open && <Notice tone="warn">Séjour terminé : consultation seule.</Notice>}
      {openAlert && <Notice tone="danger"><span data-alerte-ouverte={openAlert.status}>Alerte {openAlert.source.toUpperCase()} {openAlert.score} {openAlert.status === "ouverte" ? `sans réponse (réponse attendue avant ${timeFr(openAlert.due_at)})` : "prise en charge, examen médical en attente"}. </span><Link className="underline" href="/soins/alertes">Voir les alertes</Link></Notice>}
      <p className="mb-3 text-sm"><Link className="text-primary" href={`/admissions/${id}/securite`}>Sécurité des soins : évaluations, bilan, dispositifs, appel SBAR</Link></p>

      {open && !verified && (
        <form action={checkIdentity.bind(null, id, p.file_number)} className="mb-4 rounded-xl border-2 border-warn bg-warn-soft/40 p-3" data-verifier>
          <p className="mb-2 text-sm font-semibold">Avant tout soin : scannez le bracelet du patient</p>
          <WristbandScanner />
        </form>
      )}

      <section className="mb-5" data-medicaments>
        <h2 className="mb-2 font-semibold">Médicaments du jour</h2>
        {meds.length === 0 && <p className="text-sm text-muted">Aucune prescription en cours.</p>}
        <ul className="flex flex-col gap-2">
          {meds.map(({ it, slot, state, prn }) => (
            <li key={it.id + (slot?.toISOString() ?? "prn")} className={`rounded-xl border p-3 ${state === "en_retard" ? "border-danger" : "border-line"}`} data-dose={`${it.drug.dci}|${slot ? hhmm(slot) : "prn"}`} data-etat={state}>
              <div className="flex items-start justify-between gap-2">
                <div><b>{slot ? hhmm(slot) : "Si besoin"}</b> · {it.drug.dci} {it.drug.strength ?? ""} {it.drug.high_risk && <Badge tone="danger">Haut risque</Badge>}
                  <div className="text-sm text-muted">{it.dose} · {it.route} · {it.frequency}{it.instructions ? ` · ${it.instructions}` : ""}</div>
                  {prn && prnGiven(it.id).length > 0 && <div className="text-xs text-muted">Donné aujourd&apos;hui à {prnGiven(it.id).join(", ")}</div>}
                </div>
                {!prn && <Badge tone={SLOT_LABEL[state].tone}>{SLOT_LABEL[state].label}</Badge>}
              </div>
              {open && (prn || state === "a_faire" || state === "en_retard") && (
                <form action={giveDose.bind(null, id, it.id, slot?.toISOString() ?? null)} className="mt-2 flex flex-col gap-2">
                  <input name="box" className={inp} placeholder={it.drug.gtin ? "Scannez la boîte (code GS1) : obligatoire" : "Scannez la boîte (code GS1)"} aria-label="Code de la boîte" data-box />
                  {!verified && <input name="note" className={inp} placeholder="Justification si bracelet non scanné" />}
                  <div className="grid grid-cols-2 gap-2">
                    <button name="status" value="donne" className="rounded-lg bg-ok px-3 py-3 font-semibold text-white">Donné</button>
                    <details className="rounded-lg border border-line"><summary className="cursor-pointer px-3 py-3 text-center text-sm">Non donné…</summary>
                      <div className="flex flex-col gap-2 p-2">
                        <select name="status_nd" className={inp} aria-label="Motif" defaultValue="non_donne"><option value="non_donne">Non donné</option><option value="refuse">Refusé</option><option value="reporte">Reporté</option></select>
                        <input name="note" className={inp} placeholder="Motif (obligatoire)" />
                        <button name="status" value="non_donne" className="rounded-lg border border-warn px-3 py-2 text-sm font-semibold">Enregistrer</button>
                      </div>
                    </details>
                  </div>
                </form>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section className="mb-5" data-plan-soins>
        <h2 className="mb-2 font-semibold">Plan de soins du jour</h2>
        {care.length === 0 && <p className="text-sm text-muted">Aucun soin planifié.</p>}
        <ul className="flex flex-col gap-2">
          {care.map(({ t, slot, done, state }) => (
            <li key={t.id + slot.toISOString()} className={`rounded-xl border p-3 ${state === "en_retard" ? "border-danger" : "border-line"}`} data-soin={`${t.label}|${hhmm(slot)}`} data-etat={state}>
              <div className="flex items-start justify-between gap-2">
                <div><b>{hhmm(slot)}</b> · {t.label}<div className="text-xs text-muted">{CARE_KIND[t.kind]}{done?.value ? ` · ${done.value}` : ""}</div></div>
                <Badge tone={SLOT_LABEL[state].tone}>{SLOT_LABEL[state].label}</Badge>
              </div>
              {open && (state === "a_faire" || state === "en_retard") && (
                <form action={logTask.bind(null, id, t.id, slot.toISOString())} className="mt-2 flex flex-col gap-2">
                  <input name="value" className={inp} placeholder={t.kind === "glycemie" ? "Résultat (g/L)" : "Observation (facultatif)"} />
                  <div className="grid grid-cols-2 gap-2">
                    <button name="status" value="fait" className="rounded-lg bg-ok px-3 py-3 font-semibold text-white">Fait</button>
                    <details className="rounded-lg border border-line"><summary className="cursor-pointer px-3 py-3 text-center text-sm">Non fait…</summary>
                      <div className="flex flex-col gap-2 p-2"><input name="note" className={inp} placeholder="Pourquoi ? (obligatoire)" /><button name="status" value="non_fait" className="rounded-lg border border-warn px-3 py-2 text-sm font-semibold">Enregistrer</button></div>
                    </details>
                  </div>
                </form>
              )}
            </li>
          ))}
        </ul>
        {open && (tasks ?? []).length > 0 && (
          <details className="mt-2 text-sm"><summary className="cursor-pointer text-muted">Arrêter un soin</summary>
            <ul className="mt-2 flex flex-col gap-1">{(tasks ?? []).map((t) => <li key={t.id} className="flex items-center justify-between gap-2">{t.label} ({(t.times as string[]).join(", ")})<form action={stopTask.bind(null, id, t.id)}><button className="text-danger underline">Arrêter</button></form></li>)}</ul>
          </details>
        )}
        {open && (
          <details className="mt-3 rounded-xl border border-line p-3" data-planifier><summary className="cursor-pointer font-semibold">+ Planifier un soin</summary>
            <form action={planTask.bind(null, id)} className="mt-2 flex flex-col gap-2">
              <select name="kind" className={inp} aria-label="Type de soin">{Object.entries(CARE_KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
              <input name="label" className={inp} placeholder="Libellé (ex. pansement talon droit)" aria-label="Libellé" />
              <input name="times" className={inp} placeholder="Heures : 8, 14, 20 ou 08:30" aria-label="Heures" required />
              <label className="text-sm text-muted">Jusqu&apos;au (facultatif)<input type="date" name="end_on" className={inp} /></label>
              <Submit>Ajouter au plan</Submit>
            </form>
          </details>
        )}
      </section>

      {open && (
        <section className="mb-5" data-constantes>
          <h2 className="mb-2 font-semibold">Constantes</h2>
          <form action={quickVitals.bind(null, id, p.id)} className="grid grid-cols-3 gap-2">
            <input name="sys" inputMode="numeric" className={inp} placeholder="TA sys" aria-label="TA systolique" />
            <input name="dia" inputMode="numeric" className={inp} placeholder="TA dia" aria-label="TA diastolique" />
            <input name="hr" inputMode="numeric" className={inp} placeholder="FC" aria-label="FC" />
            <input name="rr" inputMode="numeric" className={inp} placeholder="FR" aria-label="FR" />
            <input name="spo2" inputMode="numeric" className={inp} placeholder="SpO₂" aria-label="SpO2" />
            <input name="temp" inputMode="decimal" className={inp} placeholder="T°" aria-label="Température" />
            <input name="pain" inputMode="numeric" className={inp} placeholder="Douleur /10" aria-label="Douleur" />
            <input name="glucose" inputMode="decimal" className={inp} placeholder="Glycémie" aria-label="Glycémie" />
            <select name="consciousness" className={inp} aria-label="Conscience"><option value="A">Alerte</option><option value="C">Confus</option><option value="V">Voix</option><option value="P">Douleur</option><option value="U">Aréactif</option></select>
            <label className="col-span-3 flex items-center gap-2 text-sm"><input type="checkbox" name="o2" value="1" /> Sous oxygène</label>
            {child && <fieldset className="col-span-3 flex flex-col gap-2 rounded-lg border border-line p-2" data-pews><legend className="px-1 text-sm font-semibold">Score pédiatrique (PEWS)</legend>
              {PEWS.map((it) => <select key={it.key} name={it.key} className={inp} aria-label={it.label} defaultValue=""><option value="">{it.label} : —</option>{it.options.map((o, k) => <option key={k} value={k}>{it.label} {k} : {o}</option>)}</select>)}
              <select name="pews_extra" className={inp} aria-label="Majorations" defaultValue="0"><option value="0">Pas de majoration</option><option value="2">Nébulisations ¼ h ou vomissements post-op (+2)</option><option value="4">Les deux (+4)</option></select>
            </fieldset>}
            <div className="col-span-3"><Submit className="w-full">Enregistrer les constantes</Submit></div>
          </form>
        </section>
      )}

      {open && (
        <section data-transmission>
          <h2 className="mb-2 font-semibold">Transmission ciblée</h2>
          <form action={quickNote.bind(null, id)} className="flex flex-col gap-2">
            <input name="target" list="cibles" className={inp} placeholder="Cible (douleur, chute, alimentation…)" aria-label="Cible" />
            <datalist id="cibles">{["Douleur", "Chute", "Alimentation", "Élimination", "Sommeil", "Anxiété", "Plaie", "Fièvre", "Mobilité", "Famille"].map((c) => <option key={c} value={c} />)}</datalist>
            <textarea name="data" className={inp} rows={2} placeholder="Données" aria-label="Données" />
            <textarea name="actions" className={inp} rows={2} placeholder="Actions" aria-label="Actions" />
            <textarea name="results" className={inp} rows={2} placeholder="Résultats" aria-label="Résultats" />
            <Submit>Enregistrer la transmission</Submit>
          </form>
        </section>
      )}
    </div>
  );
}
