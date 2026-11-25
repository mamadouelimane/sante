import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, Field, Input, LinkButton, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr, fullName } from "@/lib/format";
import { MOTHER_DANGER, POSTNATAL_CONTACTS, epdsReading, meowsReading } from "@/lib/maternity-safety";
import { PregnancyNav } from "../../preg-nav";
import { addMaternalObs, savePostnatal } from "../../safety-actions";

export const metadata = { title: "Suites de couches" };
export const dynamic = "force-dynamic";
const OK: Record<string, string> = { meows: "Constantes enregistrées.", contact: "Contact post-natal enregistré." };
const local = (d = new Date()) => d.toISOString().slice(0, 16);

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const { id } = await params; const sp = await searchParams;
  const staff = await requireRole(["admin", "medecin", "infirmier", "direction", "qualite"]);
  const write = can(staff, ["admin", "medecin", "infirmier"]);
  const supabase = await createClient();
  const { data: g } = await supabase.from("pregnancies").select("id, status, gravida, para, patient:patients(first_name, last_name, file_number)").eq("id", id).maybeSingle();
  if (!g) notFound();
  const p = g.patient as unknown as { first_name: string; last_name: string; file_number: string };
  const [{ data: obs }, { data: visits }, { data: del }] = await Promise.all([
    supabase.from("maternal_obs").select("*, who:profiles(full_name)").eq("pregnancy_id", id).order("observed_at", { ascending: false }).limit(50),
    supabase.from("postnatal_visits").select("*").eq("pregnancy_id", id),
    supabase.from("deliveries").select("id, delivered_at, babies:newborns(id, rank, alive, weight_g, sex)").eq("pregnancy_id", id).maybeSingle(),
  ]);
  const last = (obs ?? [])[0];
  const byContact = new Map((visits ?? []).map((v) => [v.contact, v]));
  const born = del ? new Date(del.delivered_at) : null;
  const dueDate = (days: number) => born ? new Date(+born + days * 864e5).toISOString().slice(0, 10) : null;
  const today = new Date().toISOString().slice(0, 10);
  return (
    <>
      <PageHeader title={`Suites de couches — ${fullName(p)}`} subtitle={`${p.file_number}${del ? ` · accouchée le ${dateTimeFr(del.delivered_at)}` : " · pas encore accouchée"}`}
        actions={<LinkButton variant="secondary" href="/maternite">Toutes les grossesses</LinkButton>} />
      <PregnancyNav id={id} current="suites" />
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      {last && <Notice tone={meowsReading(last.reds, last.yellows).tone === "danger" ? "danger" : meowsReading(last.reds, last.yellows).tone === "warn" ? "warn" : "ok"}>
        <span data-meows={last.trigger ? "alerte" : "ok"}>Score d&apos;alerte obstétrical (MEOWS) du {dateTimeFr(last.observed_at)} : {meowsReading(last.reds, last.yellows).text}.</span></Notice>}

      {del && (
        <Card title="Nouveau-nés" className="mb-6">
          <div className="flex flex-wrap gap-2">{(del.babies as { id: string; rank: number; alive: boolean; weight_g: number | null; sex: string | null }[]).filter((b) => b.alive).map((b) =>
            <LinkButton key={b.id} variant="secondary" href={`/maternite/nouveau-ne/${b.id}`}>Enfant {b.rank}{b.sex ? ` (${b.sex})` : ""}{b.weight_g ? ` · ${b.weight_g} g` : ""} : surveillance</LinkButton>)}</div>
        </Card>)}

      <div className="grid gap-6 xl:grid-cols-2">
        <Card title="Contacts post-natals (OMS : 24 h, J3, J7-14, 6 semaines)">
          <ul className="mb-4 flex flex-wrap gap-2 text-xs">{POSTNATAL_CONTACTS.map((c) => {
            const v = byContact.get(c.key), due = dueDate(c.days);
            return <li key={c.key} data-contact={c.key} className={`rounded-full border px-2 py-1 ${v ? "border-ok bg-ok-soft" : due && due < today ? "border-warn bg-warn-soft" : "border-line text-muted"}`}>{c.label}{v ? " ✓" : due ? ` · avant le ${dateFr(due)}` : ""}</li>;
          })}</ul>
          <Table head={["Contact", "Date", "Saignement", "TA", "EPDS", "Allaitement", "Signes de danger"]} empty="Aucun contact enregistré.">
            {POSTNATAL_CONTACTS.filter((c) => byContact.has(c.key)).map((c) => { const v = byContact.get(c.key)!; return (
              <tr key={c.key}><Td>{c.label}</Td><Td>{dateFr(v.visit_date)}</Td><Td>{v.bleeding ?? "—"}</Td><Td>{v.sys ? `${v.sys}/${v.dia}` : "—"}</Td>
                <Td>{v.epds !== null ? <Badge tone={epdsReading(v.epds).tone}>{v.epds}</Badge> : "—"}</Td><Td>{v.breastfeeding ?? "—"}</Td><Td className="text-xs">{v.danger_signs.join(", ") || "—"}</Td></tr>); })}
          </Table>
          {(visits ?? []).some((v) => v.epds !== null && v.epds >= 13) && <Notice tone="danger">{epdsReading(13).text}.</Notice>}
          {write && (
            <form action={savePostnatal.bind(null, id)} className="mt-4 grid gap-2 border-t border-line pt-3 sm:grid-cols-4" data-postnatal-form>
              <Field label="Contact"><Select name="contact" defaultValue={POSTNATAL_CONTACTS.find((c) => !byContact.has(c.key))?.key ?? "s6"}>{POSTNATAL_CONTACTS.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}</Select></Field>
              <Field label="Date"><Input type="date" name="visit_date" defaultValue={today} /></Field>
              <Field label="Saignement"><Select name="bleeding" defaultValue=""><option value="">—</option><option value="aucun">Aucun</option><option value="normal">Normal</option><option value="abondant">Abondant</option></Select></Field>
              <Field label="Utérus"><Select name="uterus" defaultValue=""><option value="">—</option><option value="involue">Bien rétracté</option><option value="mou">Mou</option><option value="douloureux">Douloureux</option></Select></Field>
              <Field label="TA syst."><Input name="sys" inputMode="numeric" /></Field>
              <Field label="TA diast."><Input name="dia" inputMode="numeric" /></Field>
              <Field label="Température"><Input name="temp" inputMode="decimal" /></Field>
              <Field label="Score EPDS (0-30)" hint="Échelle d'Édimbourg"><Input name="epds" type="number" min={0} max={30} /></Field>
              <Field label="Allaitement"><Select name="breastfeeding" defaultValue=""><option value="">—</option><option value="exclusif">Exclusif</option><option value="mixte">Mixte</option><option value="artificiel">Artificiel</option></Select></Field>
              <Field label="Contraception"><Input name="contraception" placeholder="Implant, DIU, MAMA…" /></Field>
              <Field label="Périnée"><Input name="perineum" /></Field>
              <Field label="Seins"><Input name="breasts" /></Field>
              <fieldset className="text-xs sm:col-span-4"><legend className="mb-1 text-sm font-medium">Signes de danger chez la mère</legend>
                {MOTHER_DANGER.map((s) => <label key={s} className="mr-3 inline-flex items-center gap-1"><input type="checkbox" name="danger" value={s} /> {s}</label>)}</fieldset>
              <Field label="Observations" className="sm:col-span-4"><Input name="notes" /></Field>
              <div className="sm:col-span-4"><Submit>Enregistrer le contact</Submit></div>
            </form>)}
        </Card>
        <Card title="Score d'alerte obstétrical (MEOWS)">
          <Table head={["Heure", "FR", "SpO₂", "T°", "TA", "FC", "Conscience", "Lochies", "Score", "Par"]} empty="Aucune constante.">
            {(obs ?? []).map((o) => { const r = meowsReading(o.reds, o.yellows); return (
              <tr key={o.id} data-meows-row={o.trigger ? "alerte" : "ok"}><Td>{dateTimeFr(o.observed_at)}</Td><Td>{o.rr ?? "—"}</Td><Td>{o.spo2 ?? "—"}</Td><Td>{o.temp ?? "—"}</Td><Td>{o.sys ? `${o.sys}/${o.dia ?? "—"}` : "—"}</Td>
                <Td>{o.hr ?? "—"}</Td><Td>{o.consciousness ?? "—"}</Td><Td>{o.lochia ?? "—"}</Td><Td><Badge tone={r.tone}>{o.reds} R · {o.yellows} J</Badge></Td><Td className="text-xs">{(o.who as { full_name: string } | null)?.full_name}</Td></tr>); })}
          </Table>
          {write && (
            <form action={addMaternalObs.bind(null, id)} className="mt-4 grid gap-2 border-t border-line pt-3 sm:grid-cols-5" data-meows-form>
              <Field label="Heure" className="sm:col-span-2"><Input type="datetime-local" name="observed_at" defaultValue={local()} /></Field>
              <Field label="Fréq. resp."><Input name="rr" inputMode="numeric" /></Field>
              <Field label="SpO₂ (%)"><Input name="spo2" inputMode="numeric" /></Field>
              <Field label="Température"><Input name="temp" inputMode="decimal" /></Field>
              <Field label="TA syst."><Input name="sys" inputMode="numeric" /></Field>
              <Field label="TA diast."><Input name="dia" inputMode="numeric" /></Field>
              <Field label="Pouls"><Input name="hr" inputMode="numeric" /></Field>
              <Field label="Conscience"><Select name="consciousness" defaultValue="A"><option value="A">Alerte</option><option value="V">Répond à la voix</option><option value="P">Répond à la douleur</option><option value="U">Ne répond pas</option></Select></Field>
              <Field label="Douleur (0-10)"><Input name="pain" type="number" min={0} max={10} /></Field>
              <Field label="Lochies"><Select name="lochia" defaultValue=""><option value="">—</option><option value="normales">Normales</option><option value="abondantes">Abondantes</option><option value="malodorantes">Malodorantes</option></Select></Field>
              <Field label="Protéinurie"><Select name="proteinuria" defaultValue=""><option value="">—</option>{["neg", "traces", "+", "++", "+++"].map((v) => <option key={v} value={v}>{v}</option>)}</Select></Field>
              <Field label="Remarque" className="sm:col-span-3"><Input name="note" /></Field>
              <div className="sm:col-span-5"><Submit>Enregistrer</Submit></div>
            </form>)}
          <p className="mt-2 text-xs text-muted">1 paramètre en zone rouge ou 2 en zone jaune : le médecin est prévenu automatiquement.</p>
          <p className="mt-1 text-xs"><Link className="text-primary" href="/maternite">Retour aux grossesses</Link></p>
        </Card>
      </div>
    </>
  );
}
