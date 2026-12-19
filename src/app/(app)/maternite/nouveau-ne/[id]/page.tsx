import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, Field, Input, LinkButton, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr } from "@/lib/format";
import { BABY_DANGER, NB_FEEDING, POSTNATAL_CONTACTS, WHO_WEIGHT, bhutani, weightLoss } from "@/lib/maternity-safety";
import { addNewbornCheck, neonatalUnit } from "../../safety-actions";

export const metadata = { title: "Surveillance du nouveau-né" };
export const dynamic = "force-dynamic";
const OK: Record<string, string> = { examen: "Examen enregistré.", admis: "Admis en néonatologie.", sorti: "Sortie de néonatologie enregistrée." };
const local = (d = new Date()) => d.toISOString().slice(0, 16);
type C = { id: string; checked_at: string; contact: string | null; weight_g: number | null; length_cm: number | null; head_cm: number | null; temp: number | null; bilirubin: number | null;
  feeding: string | null; kangaroo_hours: number | null; cord: string | null; danger_signs: string[]; note: string | null; who: { full_name: string } | null };

/** Poids sur la courbe OMS poids pour l'âge (médiane et -2 ET), en âge corrigé pour un prématuré. */
function Growth({ sex, born, birthW, checks, correctionWeeks }: { sex: "M" | "F"; born: number; birthW: number | null; checks: C[]; correctionWeeks: number }) {
  const ref = WHO_WEIGHT[sex];
  const pts = [...(birthW ? [{ t: born, w: birthW }] : []), ...checks.filter((c) => c.weight_g).map((c) => ({ t: +new Date(c.checked_at), w: c.weight_g! }))];
  const W = 560, H = 220, L = 40, T = 10, PW = W - L - 10, PH = H - T - 30;
  const x = (wk: number) => L + (wk / 13) * PW, y = (kg: number) => T + PH - ((kg - 1) / 6.5) * PH;
  const age = (t: number) => Math.max(0, (t - born) / (7 * 864e5) - correctionWeeks);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Courbe de poids" data-courbe>
      {[1, 2, 3, 4, 5, 6, 7].map((kg) => <g key={kg}><line x1={L} x2={L + PW} y1={y(kg)} y2={y(kg)} stroke="#e5e7eb" /><text x={L - 6} y={y(kg) + 4} fontSize="10" textAnchor="end" fill="#6b7280">{kg} kg</text></g>)}
      {[0, 2, 4, 6, 8, 10, 12].map((w) => <text key={w} x={x(w)} y={H - 12} fontSize="10" textAnchor="middle" fill="#6b7280">{w}</text>)}
      <text x={L + PW} y={H - 1} fontSize="10" textAnchor="end" fill="#6b7280">semaines{correctionWeeks > 0 ? " (âge corrigé)" : ""}</text>
      <polyline fill="none" stroke="#047857" strokeWidth="1.5" points={ref.median.map((kg, i) => `${x(i)},${y(kg)}`).join(" ")} />
      <polyline fill="none" stroke="#d97706" strokeWidth="1.5" strokeDasharray="5 3" points={ref.minus2.map((kg, i) => `${x(i)},${y(kg)}`).join(" ")} />
      <polyline fill="none" stroke="#1d4ed8" strokeWidth="2" points={pts.map((p) => `${x(Math.min(13, age(p.t)))},${y(p.w / 1000)}`).join(" ")} />
      {pts.map((p, i) => <circle key={i} cx={x(Math.min(13, age(p.t)))} cy={y(p.w / 1000)} r="3" fill="#1d4ed8" />)}
    </svg>
  );
}

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const { id } = await params; const sp = await searchParams;
  const staff = await requireRole(["admin", "medecin", "infirmier", "direction", "qualite"]);
  const write = can(staff, ["admin", "medecin", "infirmier"]);
  const supabase = await createClient();
  const { data: nb } = await supabase.from("newborns").select("*, delivery:deliveries(delivered_at, ga_weeks, pregnancy_id, pregnancy:pregnancies(patient:patients(first_name, last_name)))").eq("id", id).maybeSingle();
  if (!nb) notFound();
  const d = nb.delivery as { delivered_at: string; ga_weeks: number | null; pregnancy_id: string; pregnancy: { patient: { first_name: string; last_name: string } } };
  const { data: rows } = await supabase.from("newborn_checks").select("*, who:profiles(full_name)").eq("newborn_id", id).order("checked_at");
  const checks = (rows ?? []) as unknown as C[];
  const birthTime = nb.born_at ?? d.delivered_at;
  const born = +new Date(birthTime);
  const lastW = [...checks].reverse().find((c) => c.weight_g)?.weight_g ?? null;
  const loss = weightLoss(nb.weight_g, lastW);
  const lastB = [...checks].reverse().find((c) => c.bilirubin !== null);
  const bz = lastB ? bhutani((+new Date(lastB.checked_at) - born) / 36e5, lastB.bilirubin!) : null;
  const ga = d.ga_weeks ?? 40;
  const kangaroo = checks.filter((c) => c.kangaroo_hours !== null);
  const lowWeight = (nb.weight_g ?? 9999) < 2500;
  const mother = d.pregnancy.patient;
  return (
    <>
      {nb.alive && write && <LinkButton variant="secondary" href={`/etat-civil?naissance=${id}`}>Préparer le dossier d’état civil</LinkButton>}
      <PageHeader title={`Nouveau-né de ${mother.first_name} ${mother.last_name}`} subtitle={`Né le ${dateTimeFr(birthTime)} à ${ga} SA · ${nb.sex === "F" ? "fille" : nb.sex === "M" ? "garçon" : "sexe non précisé"} · ${nb.weight_g ? `${nb.weight_g} g` : "poids non noté"}`}
        actions={<><LinkButton variant="secondary" href={`/maternite/${d.pregnancy_id}/suites`}>Suites de couches</LinkButton>{nb.patient_id && <>
          <LinkButton variant="secondary" href={`/patients/${nb.patient_id}`}>Dossier</LinkButton>
          {write && <LinkButton variant="secondary" href={`/patients/${nb.patient_id}/vaccination`}>Carnet de vaccination</LinkButton>}
        </>}</>} />
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <div className="mb-6 flex flex-wrap gap-2 text-sm">
        {nb.neonatal_unit ? <Badge tone="warn">En néonatologie depuis le {dateTimeFr(nb.unit_admitted_at)}{nb.unit_reason ? ` · ${nb.unit_reason}` : ""}</Badge>
          : <Badge tone="neutral">{nb.unit_discharged_at ? `Sortie de néonatologie le ${dateTimeFr(nb.unit_discharged_at)}` : "Hors unité de néonatologie"}</Badge>}
        {ga < 37 && <Badge tone="warn">Prématuré ({ga} SA)</Badge>}
        {lowWeight && <Badge tone="warn">Faible poids de naissance : méthode kangourou</Badge>}
        {loss !== null && <Badge tone={loss > 10 ? "danger" : loss > 7 ? "warn" : "ok"}><span data-perte={loss}>Variation depuis la naissance : {loss > 0 ? "-" : "+"}{Math.abs(loss).toString().replace(".", ",")} %</span></Badge>}
        {bz && <Badge tone={bz.tone}><span data-bhutani={bz.zone}>Bilirubine {lastB!.bilirubin} µmol/l : {bz.text}</span></Badge>}
        {kangaroo.length > 0 && <Badge tone="info">Kangourou : {(kangaroo.reduce((s, c) => s + Number(c.kangaroo_hours), 0) / kangaroo.length).toFixed(1).replace(".", ",")} h/jour en moyenne</Badge>}
      </div>
      {loss !== null && loss > 10 && <Notice tone="danger">Perte de poids de plus de 10 % : évaluer l&apos;allaitement et l&apos;hydratation.</Notice>}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-6">
          <Card title="Poids sur la courbe OMS">{nb.sex === "F" || nb.sex === "M" ? <Growth sex={nb.sex} born={born} birthW={nb.weight_g} checks={checks} correctionWeeks={Math.max(0, 40 - ga)} /> : <p className="text-sm text-muted">Sexe non renseigné : courbe indisponible.</p>}
            <p className="text-xs text-muted">Vert : médiane OMS ; orange : -2 écarts-types. Prématuré : âge corrigé (40 SA - âge gestationnel).</p></Card>
          <Card title={`Examens (${checks.length})`}>
            <Table head={["Heure", "Contact", "Poids", "T°", "Bilirubine", "Alimentation", "Kangourou", "Cordon", "Signes", "Par"]} empty="Aucun examen.">
              {[...checks].reverse().map((c) => (
                <tr key={c.id} data-check><Td>{dateTimeFr(c.checked_at)}</Td><Td>{POSTNATAL_CONTACTS.find((x) => x.key === c.contact)?.label ?? (c.contact === "neonat" ? "Néonatologie" : "—")}</Td>
                  <Td>{c.weight_g ? `${c.weight_g} g` : "—"}</Td><Td>{c.temp ?? "—"}</Td><Td>{c.bilirubin ?? "—"}</Td><Td>{c.feeding ? NB_FEEDING[c.feeding] : "—"}</Td>
                  <Td>{c.kangaroo_hours !== null ? `${c.kangaroo_hours} h` : "—"}</Td><Td>{c.cord ?? "—"}</Td><Td className={`text-xs ${c.danger_signs.length ? "font-semibold text-danger" : ""}`}>{c.danger_signs.join(", ") || "—"}</Td><Td className="text-xs">{c.who?.full_name}</Td></tr>))}
            </Table>
          </Card>
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          {write && (
            <Card title="Nouvel examen">
              <form action={addNewbornCheck.bind(null, id)} className="grid gap-2 sm:grid-cols-2" data-nb-form>
                <Field label="Heure"><Input type="datetime-local" name="checked_at" defaultValue={local()} /></Field>
                <Field label="Contact"><Select name="contact" defaultValue={nb.neonatal_unit ? "neonat" : "h24"}>{POSTNATAL_CONTACTS.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}<option value="neonat">Néonatologie</option></Select></Field>
                <Field label="Poids (g)"><Input name="weight_g" inputMode="numeric" /></Field>
                <Field label="Température (°C)"><Input name="temp" inputMode="decimal" /></Field>
                <Field label="Bilirubine totale (µmol/l)"><Input name="bilirubin" inputMode="numeric" /></Field>
                <Field label="Alimentation"><Select name="feeding" defaultValue=""><option value="">—</option>{Object.entries(NB_FEEDING).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
                <Field label="Peau à peau (heures / 24 h)"><Input name="kangaroo_hours" inputMode="decimal" /></Field>
                <Field label="Cordon"><Select name="cord" defaultValue=""><option value="">—</option><option value="propre">Propre et sec</option><option value="suintant">Suintant</option><option value="infecte">Rouge ou purulent</option></Select></Field>
                <Field label="Taille (cm)"><Input name="length_cm" inputMode="decimal" /></Field>
                <Field label="Périmètre crânien (cm)"><Input name="head_cm" inputMode="decimal" /></Field>
                <fieldset className="text-xs sm:col-span-2"><legend className="mb-1 text-sm font-medium">Signes de danger</legend>
                  {BABY_DANGER.map((s) => <label key={s} className="mr-3 inline-flex items-center gap-1"><input type="checkbox" name="danger" value={s} /> {s}</label>)}</fieldset>
                <Field label="Remarque" className="sm:col-span-2"><Input name="note" /></Field>
                <div className="sm:col-span-2"><Submit>Enregistrer l&apos;examen</Submit></div>
              </form>
            </Card>)}
          {write && (
            <Card title="Unité de néonatologie">
              {nb.neonatal_unit
                ? <form action={neonatalUnit.bind(null, id, false)}><Submit variant="secondary">Sortie de néonatologie</Submit></form>
                : <form action={neonatalUnit.bind(null, id, true)} className="flex gap-2" data-nb-admit><Input name="reason" placeholder="Motif : prématurité, ictère, détresse respiratoire…" aria-label="Motif" /><Submit variant="secondary">Admettre</Submit></form>}
              <p className="mt-2 text-xs"><Link className="text-primary" href="/maternite/neonatologie">Tous les nouveau-nés suivis</Link></p>
            </Card>)}
        </div>
      </div>
    </>
  );
}
