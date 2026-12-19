import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, Field, Input, LinkButton, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { logAccess } from "@/lib/refs";
import { dateFr, dateTimeFr, fullName } from "@/lib/format";
import { ANC_SCHEDULE, DANGER_SIGNS, DELIVERY_MODE, ancAlerts, deliveryAlerts, gaWeeks } from "@/lib/maternity";
import { addAncVisit, closePregnancy, recordDelivery } from "../actions";
import { PregnancyNav } from "../preg-nav";
import { ONSET, PRESENTATION } from "@/lib/maternity-safety";

export const metadata = { title: "Suivi de grossesse" };
const OK: Record<string, string> = { partogramme_clos: "Partogramme clos : enregistrez maintenant l'accouchement ci-dessous.", declaree: "Suivi de grossesse ouvert.", cpn: "Consultation prénatale enregistrée.", accouchement: "Accouchement enregistré ; un dossier a été ouvert pour chaque enfant vivant.", close: "Grossesse clôturée." };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const { id } = await params;
  const sp = await searchParams;
  await requireRole(["admin", "medecin", "infirmier", "direction"]);
  const supabase = await createClient();
  const { data: g } = await supabase.from("pregnancies").select("*, patient:patients(id, first_name, last_name, file_number, birth_date, blood_group, allergies, phone)").eq("id", id).maybeSingle();
  if (!g) notFound();
  const p = g.patient as { id: string; first_name: string; last_name: string; file_number: string; blood_group: string | null; allergies: string[]; phone: string | null };
  await logAccess(p.id, "grossesse", id);
  const [{ data: visits }, { data: del }] = await Promise.all([
    supabase.from("anc_visits").select("*").eq("pregnancy_id", id).order("visit_date"),
    supabase.from("deliveries").select("*, babies:newborns(*)").eq("pregnancy_id", id).maybeSingle(),
  ]);
  const ga = gaWeeks(g.lmp);
  const open = g.status === "en_cours";
  const vs = visits ?? [];
  const lastAlerts = vs.length ? ancAlerts(vs.at(-1)!) : [];
  const has = (k: "td_dose" | "ipt_dose") => vs.filter((v) => v[k]).length;
  const tests = (k: "hiv_test" | "syphilis_test") => vs.find((v) => v[k])?.[k] ?? null;
  const babies = (del?.babies ?? []) as { id: string; rank: number; sex: string | null; alive: boolean; born_at: string | null; weight_g: number | null; apgar1: number | null; apgar5: number | null; patient_id: string | null; breastfed_1h: boolean; bcg: boolean; polio0: boolean; vitamin_k: boolean }[];

  return (
    <>
      <PageHeader title={`Grossesse — ${fullName(p)}`} subtitle={`${p.file_number} · G${g.gravida} P${g.para} · DDR ${dateFr(g.lmp)} · terme prévu ${dateFr(g.edd)}`}
        actions={<><LinkButton variant="secondary" href={`/patients/${p.id}`}>Dossier patient</LinkButton><LinkButton variant="secondary" href="/maternite">Toutes les grossesses</LinkButton></>} />
      <PregnancyNav id={id} current="suivi" />
      {sp.ok && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      {lastAlerts.map((a, i) => <Notice key={i} tone={a.level === "danger" ? "danger" : "warn"}>{a.text}</Notice>)}
      <div className="mb-6 flex flex-wrap gap-2 text-sm">
        <Badge tone={open ? "primary" : "ok"}>{open ? `${ga.weeks} SA + ${ga.days} j` : g.status === "accouchee" ? "Accouchée" : "Interrompue"}</Badge>
        {g.risk_factors.map((r: string) => <Badge key={r} tone="warn">{r}</Badge>)}
        {p.blood_group && <Badge tone="info">Groupe {p.blood_group}</Badge>}
        <Badge tone={has("td_dose") >= 2 ? "ok" : "warn"}>Vaccin antitétanique : {has("td_dose")} dose(s)</Badge>
        <Badge tone={has("ipt_dose") >= 3 ? "ok" : "warn"}>TPI paludisme : {has("ipt_dose")} dose(s) sur 3</Badge>
        <Badge tone={tests("hiv_test") ? (tests("hiv_test") === "positif" ? "danger" : "ok") : "warn"}>VIH : {tests("hiv_test") ?? "non testé"}</Badge>
        <Badge tone={tests("syphilis_test") ? (tests("syphilis_test") === "positif" ? "danger" : "ok") : "warn"}>Syphilis : {tests("syphilis_test") ?? "non testée"}</Badge>
      </div>

      <Card title={`Consultations prénatales (${vs.length} sur 8 recommandées)`} className="mb-6">
        <div className="mb-4 flex flex-wrap gap-2 text-xs">
          {ANC_SCHEDULE.map((w) => {
            const done = vs.some((v) => (v.ga_weeks ?? 0) >= w - 2 && (v.ga_weeks ?? 0) <= w + 2);
            return <span key={w} className={`rounded-full border px-2 py-1 ${done ? "border-ok bg-ok-soft" : w <= ga.weeks ? "border-warn bg-warn-soft" : "border-line text-muted"}`}>{w} SA {done ? "✓" : w <= ga.weeks ? "manqué" : ""}</span>;
          })}
        </div>
        <Table head={["Date", "SA", "TA", "Poids", "HU", "BCF", "Protéinurie", "Hb", "Préventions", "Alertes"]} empty="Aucune consultation prénatale.">
          {vs.map((v) => {
            const al = ancAlerts(v);
            return (
              <tr key={v.id}>
                <Td className="tabular-nums">{dateFr(v.visit_date)}</Td><Td>{v.ga_weeks}</Td><Td className="tabular-nums">{v.sys ?? "—"}/{v.dia ?? "—"}</Td>
                <Td>{v.weight ?? "—"}</Td><Td>{v.fundal_height ?? "—"}</Td><Td>{v.fetal_hr ?? "—"}</Td><Td>{v.proteinuria ?? "—"}</Td><Td>{v.hb ?? "—"}</Td>
                <Td className="text-xs">{[v.td_dose && `VAT${v.td_dose}`, v.ipt_dose && `TPI${v.ipt_dose}`, v.iron_folate && "fer", v.llin && "moustiquaire"].filter(Boolean).join(" · ") || "—"}</Td>
                <Td>{al.length ? <Badge tone={al.some((a) => a.level === "danger") ? "danger" : "warn"}>{al.length}</Badge> : "—"}</Td>
              </tr>
            );
          })}
        </Table>
        {open && (
          <form action={addAncVisit.bind(null, id, g.lmp)} className="mt-5 grid gap-3 border-t border-line pt-4 sm:grid-cols-6">
            <Field label="Date"><Input name="visit_date" type="date" defaultValue={new Date().toISOString().slice(0, 10)} /></Field>
            <Field label="TA syst."><Input name="sys" inputMode="numeric" /></Field>
            <Field label="TA diast."><Input name="dia" inputMode="numeric" /></Field>
            <Field label="Poids (kg)"><Input name="weight" inputMode="decimal" /></Field>
            <Field label="Hauteur utérine"><Input name="fundal_height" inputMode="numeric" /></Field>
            <Field label="BCF (/min)"><Input name="fetal_hr" inputMode="numeric" /></Field>
            <Field label="Protéinurie"><Select name="proteinuria" defaultValue=""><option value="">—</option>{["negative", "traces", "+", "++", "+++"].map((x) => <option key={x}>{x}</option>)}</Select></Field>
            <Field label="Hb (g/dl)"><Input name="hb" inputMode="decimal" /></Field>
            <Field label="VAT (dose n°)"><Input name="td_dose" type="number" min={1} max={5} /></Field>
            <Field label="TPI (dose n°)"><Input name="ipt_dose" type="number" min={1} max={6} /></Field>
            <Field label="Test VIH"><Select name="hiv_test" defaultValue=""><option value="">—</option><option value="negatif">Négatif</option><option value="positif">Positif</option><option value="refuse">Refusé</option></Select></Field>
            <Field label="Syphilis"><Select name="syphilis_test" defaultValue=""><option value="">—</option><option value="negatif">Négatif</option><option value="positif">Positif</option><option value="refuse">Refusé</option></Select></Field>
            <Field label="Présentation"><Input name="presentation" placeholder="céphalique" /></Field>
            <Field label="Prochain RDV"><Input name="next_visit" type="date" /></Field>
            <div className="flex flex-col justify-end gap-1 text-sm sm:col-span-2">
              <label><input type="checkbox" name="iron_folate" value="1" /> Fer + acide folique remis</label>
              <label><input type="checkbox" name="llin" value="1" /> Moustiquaire imprégnée remise</label>
              <label><input type="checkbox" name="edema" value="1" /> Œdèmes</label>
            </div>
            <fieldset className="text-sm sm:col-span-2"><legend className="font-medium">Signes de danger</legend>
              {DANGER_SIGNS.map((s) => <label key={s} className="mr-3 inline-flex items-center gap-1"><input type="checkbox" name="danger" value={s} /> {s}</label>)}
            </fieldset>
            <Field label="Observations" className="sm:col-span-6"><Input name="notes" /></Field>
            <div className="sm:col-span-6"><Submit>Enregistrer la consultation prénatale</Submit></div>
          </form>
        )}
      </Card>

      {del ? (
        <Card title="Accouchement">
          {deliveryAlerts(del, babies).map((a, i) => <Notice key={i} tone="danger">{a}</Notice>)}
          <p className="mb-3 text-sm">{dateTimeFr(del.delivered_at)} · {DELIVERY_MODE[del.mode]} · {del.ga_weeks} SA · pertes sanguines {del.blood_loss_ml ?? "—"} ml · délivrance active {del.amtsl ? "oui" : "non"}{del.complications?.length ? ` · ${del.complications.join(", ")}` : ""}</p>
          <Table head={["Enfant", "Sexe", "Poids", "Apgar 1/5", "Soins essentiels", "Dossier"]}>
            {babies.sort((a, b) => a.rank - b.rank).map((b) => (
              <tr key={b.id}>
                  <Td>{b.rank}{!b.alive && <> <Badge tone="danger">mort-né</Badge></>}{b.born_at && <div className="text-xs text-muted">{dateTimeFr(b.born_at)}</div>}</Td><Td>{b.sex ?? "—"}</Td><Td>{b.weight_g ? `${b.weight_g} g` : "—"}</Td>
                <Td>{b.apgar1 ?? "—"} / {b.apgar5 ?? "—"}</Td>
                <Td className="text-xs">{[b.breastfed_1h && "allaité < 1 h", b.vitamin_k && "vitamine K", b.bcg && "BCG", b.polio0 && "polio 0"].filter(Boolean).join(" · ") || "—"}</Td>
                <Td>{b.alive ? <Link className="text-primary" href={`/maternite/nouveau-ne/${b.id}`}>Surveillance</Link> : "—"}{b.alive && <> · <Link className="text-primary" href={`/etat-civil?naissance=${b.id}`}>État civil</Link></>}{b.patient_id && <> · <Link className="text-primary" href={`/patients/${b.patient_id}`}>Dossier</Link></>}</Td>
              </tr>
            ))}
          </Table>
        </Card>
      ) : open && (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card title="Enregistrer l'accouchement" className="lg:col-span-2">
            <form action={recordDelivery.bind(null, id)} className="grid gap-3 sm:grid-cols-4">
              <Field label="Date et heure"><Input name="delivered_at" type="datetime-local" /></Field>
              <Field label="Mode"><Select name="mode" defaultValue="voie_basse">{Object.entries(DELIVERY_MODE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
              <Field label="Pertes sanguines (ml)" hint="Puis mesurez au sac gradué à 15, 30 et 60 min (onglet Accouchement sûr)"><Input name="blood_loss_ml" type="number" min={0} /></Field>
              <Field label="Nombre d'enfants"><Input name="count" type="number" min={1} max={4} defaultValue={1} /></Field>
              <Field label="Début du travail"><Select name="labour_onset" defaultValue="spontane">{Object.entries(ONSET).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
              <Field label="Présentation"><Select name="presentation" defaultValue="cephalique">{Object.entries(PRESENTATION).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
              <Field label="Périnée"><Input name="perineum" placeholder="intact, déchirure 1er degré…" /></Field>
              <Field label="Complications (virgules)" className="sm:col-span-2"><Input name="complications" /></Field>
              <label className="flex items-end gap-2 pb-2 text-sm"><input type="checkbox" name="amtsl" value="1" defaultChecked /> Délivrance active (ocytocine)</label>
              {[1, 2, 3, 4].map((i) => (
                <fieldset key={i} className="grid gap-2 rounded-lg border border-line p-3 sm:col-span-4 sm:grid-cols-6">
                  <legend className="px-1 text-sm font-semibold">Enfant {i}{i > 1 ? " (si naissance multiple)" : ""}</legend>
                  <Field label="Sexe"><Select name={`sex_${i}`} defaultValue=""><option value="">—</option><option value="F">Fille</option><option value="M">Garçon</option></Select></Field>
                  <Field label="État"><Select name={`alive_${i}`} defaultValue="1"><option value="1">Vivant</option><option value="0">Mort-né</option></Select></Field>
                  <Field label="Date et heure propres à l’enfant" hint="Facultatif. À préciser si différentes de l’heure d’accouchement." className="sm:col-span-2">
                    <Input name={`born_at_${i}`} type="datetime-local" />
                  </Field>
                  <Field label="Poids (g)"><Input name={`weight_${i}`} type="number" /></Field>
                  <Field label="Apgar 1 min"><Input name={`apgar1_${i}`} type="number" min={0} max={10} /></Field>
                  <Field label="Apgar 5 min"><Input name={`apgar5_${i}`} type="number" min={0} max={10} /></Field>
                  <div className="flex flex-col text-xs">
                    <label><input type="checkbox" name={`breast_${i}`} value="1" /> Allaité &lt; 1 h</label>
                    <label><input type="checkbox" name={`vitk_${i}`} value="1" /> Vitamine K</label>
                    <label><input type="checkbox" name={`bcg_${i}`} value="1" /> BCG</label>
                    <label><input type="checkbox" name={`polio_${i}`} value="1" /> Polio 0</label>
                    <label><input type="checkbox" name={`hepb_${i}`} value="1" /> Hépatite B 0</label>
                    <label><input type="checkbox" name={`resus_${i}`} value="1" /> Réanimé</label>
                  </div>
                </fieldset>
              ))}
              <div className="sm:col-span-4"><Submit>Enregistrer l&apos;accouchement</Submit></div>
            </form>
          </Card>
          <Card title="Interruption de grossesse" className="h-fit">
            <form action={closePregnancy.bind(null, id)} className="flex flex-col gap-3">
              <Field label="Motif"><Input name="reason" placeholder="Fausse couche, GEU…" required /></Field>
              <Submit variant="ghost">Clôturer le suivi</Submit>
            </form>
          </Card>
        </div>
      )}
    </>
  );
}
