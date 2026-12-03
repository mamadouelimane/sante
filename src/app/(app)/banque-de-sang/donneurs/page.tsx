import Link from "next/link";
import { Badge, Card, Field, Input, Notice, PageHeader, Select, Stat } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, todayISO } from "@/lib/format";
import { GROUPS } from "@/lib/blood";
import { addCampaign, addDonor, callDonors, recordDonation, saveSettings } from "./actions";

export const dynamic = "force-dynamic";
type D = { id: string; first_name: string; last_name: string; sex: "F" | "M"; birth_date: string | null; phone: string | null; abo: string | null; rh: string | null; deferred_until: string | null; deferral_reason: string | null };
type S = { min_days_men: number | null; min_days_women: number | null; min_age: number | null; max_age: number | null };
const addDays = (d: string, n: number) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const addYears = (d: string, n: number) => `${Number(d.slice(0, 4)) + n}${d.slice(4)}`;

/** Même règle que blood_donor_next_date : date à partir de laquelle le donneur peut donner (null = apte). */
function nextDate(d: D, last: string | undefined, s: S | null) {
  const c = [d.deferred_until ? addDays(d.deferred_until, 1) : null, last && s ? ((n) => (n ? addDays(last, n) : null))(d.sex === "M" ? s.min_days_men : s.min_days_women) : null,
    d.birth_date && s?.min_age ? addYears(d.birth_date, s.min_age) : null].filter(Boolean) as string[];
  return c.length ? c.sort().at(-1)! : null;
}

/** Donneurs de sang et collectes : fichier, aptitude selon les règles de l'établissement, dons et ajournements, appel des donneurs aptes. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "labo", "medecin", "direction"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const today = todayISO(), q = (sp.q ?? "").trim();
  let dq = supabase.from("blood_donors").select("id, first_name, last_name, sex, birth_date, phone, abo, rh, deferred_until, deferral_reason").order("last_name").limit(200);
  if (q) dq = dq.or(`last_name.ilike.%${q.replace(/[,%()]/g, "")}%,first_name.ilike.%${q.replace(/[,%()]/g, "")}%,phone.ilike.%${q.replace(/[,%()]/g, "")}%`);
  const [{ data: donors }, { data: dons }, { data: set }, { data: camps }] = await Promise.all([
    dq, supabase.from("blood_donations").select("donor_id, donated_on, outcome, campaign_id").order("donated_on", { ascending: false }),
    supabase.from("blood_donation_settings").select("min_days_men, min_days_women, min_age, max_age").maybeSingle(),
    supabase.from("blood_campaigns").select("id, name, place, held_on, target").gte("held_on", addDays(today, -90)).order("held_on", { ascending: false }),
  ]);
  const s = set as S | null, Dn = (donors ?? []) as D[], Do = dons ?? [];
  const last = (id: string) => Do.find((x) => x.donor_id === id && x.outcome === "prelevee")?.donated_on as string | undefined;
  const rows = Dn.map((d) => ({ d, last: last(d.id), next: nextDate(d, last(d.id), s) }));
  const able = rows.filter((r) => !r.next || r.next <= today).length;
  const lab = can(staff, ["admin", "labo"]);
  const noRule = !s || (s.min_days_men == null && s.min_days_women == null);
  const upcoming = (camps ?? []).filter((c) => c.held_on >= today);
  const OK: Record<string, string> = { regles: "Règles enregistrées.", donneur: "Donneur enregistré.", prelevee: "Don enregistré, poche de sang total mise en stock.", ajournee: "Ajournement enregistré.", collecte: "Collecte créée.", appel: `${sp.n ?? 0} donneur(s) apte(s) appelé(s) par SMS.` };
  return (
    <>
      <PageHeader title="Donneurs et collectes" subtitle="Fichier des donneurs, aptitude, dons et campagnes de collecte" actions={<Link className="text-sm text-primary" href="/banque-de-sang">Banque de sang</Link>} />
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <div className="mb-4 grid gap-3 sm:grid-cols-4" data-kpi>
        <Stat label="Donneurs" value={Dn.length} />
        <Stat label="Aptes aujourd'hui" value={able} />
        <Stat label="Dons prélevés (90 j)" value={Do.filter((x) => x.outcome === "prelevee" && x.donated_on >= addDays(today, -90)).length} />
        <Stat label="Collectes à venir" value={upcoming.length} />
      </div>
      {noRule && <Notice tone="info">Aucun intervalle minimal entre deux dons n&apos;est fixé : renseignez les règles de l&apos;établissement (ou celles du CNTS) pour que l&apos;aptitude soit contrôlée.</Notice>}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Donneurs" className="lg:col-span-2">
          <form className="mb-3 flex gap-2"><Input name="q" defaultValue={q} placeholder="Nom, prénom ou téléphone" /><Submit variant="secondary">Chercher</Submit></form>
          <ul className="divide-y divide-line text-sm" data-donneurs>{rows.map(({ d, last: l, next }) => (
            <li key={d.id} className="py-2" data-donneur={d.id}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium">{d.last_name.toUpperCase()} {d.first_name} <span className="text-muted">· {d.sex === "F" ? "femme" : "homme"}{d.abo ? ` · ${d.abo}${d.rh}` : ""}{d.phone ? ` · ${d.phone}` : ""}{l ? ` · dernier don le ${dateFr(l)}` : ""}</span></span>
                <span data-aptitude>{!next || next <= today ? <Badge tone="ok">apte</Badge> : <Badge tone="warn">{d.deferred_until && next === addDays(d.deferred_until, 1) ? `ajourné jusqu'au ${dateFr(d.deferred_until)}` : `apte le ${dateFr(next)}`}</Badge>}</span>
              </div>
              {d.deferral_reason && d.deferred_until && d.deferred_until >= today && <p className="text-xs text-muted">Motif : {d.deferral_reason}</p>}
              {lab && (
                <details className="mt-1"><summary className="cursor-pointer text-xs text-primary">Enregistrer un don</summary>
                  <div className="mt-2 grid gap-3 sm:grid-cols-2">
                    <form action={recordDonation.bind(null, d.id, "prelevee")} className="grid gap-2 rounded-lg border border-line p-2" data-prelever>
                      <Input name="unit_number" placeholder="N° de poche" required /><Input name="expiry" type="date" required aria-label="Péremption" />
                      <Select name="campaign_id" defaultValue=""><option value="">Hors collecte</option>{(camps ?? []).filter((c) => c.held_on <= today).map((c) => <option key={c.id} value={c.id}>{c.name} ({dateFr(c.held_on)})</option>)}</Select>
                      <Submit className="px-2 py-1" pendingText="…">Don prélevé</Submit>
                    </form>
                    <form action={recordDonation.bind(null, d.id, "ajournee")} className="grid gap-2 rounded-lg border border-line p-2" data-ajourner>
                      <Input name="reason" placeholder="Motif (hémoglobine, traitement…)" required /><Input name="until" type="date" aria-label="Ajourné jusqu'au" />
                      <Submit variant="secondary" className="px-2 py-1" pendingText="…">Ajourner</Submit>
                    </form>
                  </div>
                </details>)}
            </li>))}</ul>
        </Card>
        <div className="grid content-start gap-4">
          {lab && (
            <Card title="Nouveau donneur">
              <form action={addDonor} className="grid gap-2" data-form-donneur>
                <Input name="last_name" placeholder="Nom" required /><Input name="first_name" placeholder="Prénom" required />
                <Select name="sex" defaultValue="F"><option value="F">Femme</option><option value="M">Homme</option></Select>
                <Field label="Date de naissance"><Input name="birth_date" type="date" max={today} /></Field>
                <Input name="phone" placeholder="Téléphone" />
                <Select name="group" defaultValue=""><option value="">Groupe inconnu</option>{GROUPS.map((g) => <option key={g} value={g}>{g}</option>)}</Select>
                <Submit>Enregistrer</Submit>
              </form>
            </Card>)}
          <Card title="Collectes">
            {lab && (
              <form action={addCampaign} className="mb-3 grid gap-2" data-form-collecte>
                <Input name="name" placeholder="Nom de la collecte" required /><Input name="place" placeholder="Lieu" />
                <Input name="held_on" type="date" min={today} required aria-label="Date" /><Input name="target" type="number" min={1} placeholder="Objectif de poches" />
                <Submit variant="secondary">Créer la collecte</Submit>
              </form>)}
            <ul className="divide-y divide-line text-sm" data-collectes>{(camps ?? []).map((c) => {
              const n = Do.filter((x) => x.campaign_id === c.id && x.outcome === "prelevee").length;
              return (
                <li key={c.id} className="py-2" data-collecte={c.id}>
                  <span className="font-medium">{c.name}</span> · {dateFr(c.held_on)}{c.place ? ` · ${c.place}` : ""} · {n}{c.target ? `/${c.target}` : ""} poche(s)
                  {lab && c.held_on >= today && (
                    <form action={callDonors.bind(null, c.id)} className="mt-1 flex gap-2">
                      <Select name="group" defaultValue="" className="w-28"><option value="">Tous groupes</option>{GROUPS.map((g) => <option key={g} value={g}>{g}</option>)}</Select>
                      <Submit variant="secondary" className="px-2 py-1" pendingText="…">Appeler les donneurs aptes</Submit>
                    </form>)}
                </li>);
            })}</ul>
          </Card>
          {lab && (
            <Card title="Règles d'aptitude de l'établissement">
              <form action={saveSettings} className="grid grid-cols-2 gap-2" data-form-regles>
                <Field label="Jours entre 2 dons (hommes)"><Input name="min_days_men" type="number" defaultValue={s?.min_days_men ?? ""} /></Field>
                <Field label="Jours entre 2 dons (femmes)"><Input name="min_days_women" type="number" defaultValue={s?.min_days_women ?? ""} /></Field>
                <Field label="Âge minimal"><Input name="min_age" type="number" defaultValue={s?.min_age ?? ""} /></Field>
                <Field label="Âge maximal"><Input name="max_age" type="number" defaultValue={s?.max_age ?? ""} /></Field>
                <div className="col-span-2"><Submit variant="secondary">Enregistrer les règles</Submit></div>
              </form>
            </Card>)}
        </div>
      </div>
    </>
  );
}
