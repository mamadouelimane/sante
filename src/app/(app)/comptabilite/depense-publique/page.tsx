import Link from "next/link";
import { Badge, Button, Card, Field, Input, Notice, PageHeader, Select, Stat, Table, Td } from "@/components/ui";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fcfa, todayISO } from "@/lib/format";
import { AccountingNav } from "../nav";
import { addBudgetLine, commit, decide, liquidate, mandate, pay, savePfSettings, takeCharge } from "./actions";

export const metadata = { title: "Dépense publique (EPS)" };
const VUES = [["engagements", "Engagements"], ["liquidations", "Liquidations"], ["mandats", "Mandats et paiements"], ["situation", "Situation d’exécution"], ["comptes", "Compte administratif et compte de gestion"], ["reglages", "Désignations"]] as const;
const C_STATUS: Record<string, { label: string; tone: "info" | "ok" | "warn" | "neutral" | "danger" }> = { propose: { label: "Proposé, visa attendu", tone: "warn" }, engage: { label: "Engagé", tone: "info" }, solde: { label: "Soldé", tone: "ok" }, annule: { label: "Refusé / annulé", tone: "neutral" } };
const M_STATUS: Record<string, { label: string; tone: "info" | "ok" | "warn" | "neutral" | "danger" }> = { emis: { label: "Émis, chez le comptable", tone: "warn" }, pris_en_charge: { label: "Pris en charge", tone: "info" }, rejete: { label: "Rejeté", tone: "danger" }, paye: { label: "Payé", tone: "ok" } };
type X = { line_id: string; account_prefix: string; label: string; kind: string; credits: number; engaged: number; liquidated: number; mandated: number; taken: number; paid: number; realized: number | null };
type Cm = { id: string; number: number; year: number; object: string; amount: number; status: string; cancel_reason: string | null; created_at: string; line: { label: string; account_prefix: string } | null; supplier: { name: string } | null; liquidations: { id: string; amount: number }[] };
type Lq = { id: string; amount: number; invoice_ref: string; service_done_on: string; commitment: { number: number; year: number; object: string; supplier: { name: string } | null } | null; mandates: { id: string; number: number; status: string; reject_reason: string | null }[] };
type Mn = { id: string; number: number; year: number; amount: number; status: string; reject_reason: string | null; issued_at: string; paid_at: string | null; liquidation: { invoice_ref: string; commitment: { number: number; object: string; supplier: { name: string } | null } | null } | null };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "direction", "comptable", "achats"]);
  const sp = await searchParams;
  const vue = VUES.some(([k]) => k === sp.vue) ? sp.vue : "engagements";
  const year = Number(sp.annee) || new Date().getFullYear();
  const supabase = await createClient();
  const [{ data: st }, { data: ord }, { data: cpt }] = await Promise.all([
    supabase.from("public_finance_settings").select("enabled, ordonnateurs, comptables").maybeSingle(),
    supabase.rpc("pf_is", { p_kind: "ordonnateur" }), supabase.rpc("pf_is", { p_kind: "comptable" }),
  ]);
  const enabled = !!st?.enabled, isOrd = !!ord, isCpt = !!cpt;
  const q = async <T,>(p: PromiseLike<{ data: unknown }>) => ((await p).data ?? []) as T;
  const exec = await q<X[]>(supabase.rpc("pf_execution", { p_year: year }));
  const expLines = exec.filter((l) => l.kind !== "recette");
  const role = isOrd ? "Vous êtes ordonnateur" : isCpt ? "Vous êtes agent comptable" : "Administrateur de crédits";
  return (
    <>
      <PageHeader title="Chaîne de la dépense publique" subtitle={`Établissement public de santé — exercice ${year}. ${enabled ? role : "Module non activé"}`} />
      <AccountingNav current="/comptabilite/depense-publique" />
      <div className="mb-4 flex flex-wrap gap-2 print:hidden">{VUES.map(([k, l]) => <Link key={k} href={`?vue=${k}&annee=${year}`} className={`rounded-full border px-3 py-1 text-sm ${vue === k ? "border-primary bg-primary text-white" : "border-line"}`}>{l}</Link>)}</div>
      {sp.ok && <Notice tone="ok">Enregistré.</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      {!enabled && vue !== "reglages" && <Notice tone="info">Ce module s’adresse aux établissements publics de santé : le directeur ordonne les dépenses, l’agent comptable particulier les paie après contrôle. Activez-le et désignez les personnes dans l’onglet Désignations.</Notice>}
      {vue === "engagements" && <Engagements year={year} lines={expLines} canDecide={isOrd} canCommit={enabled && !isCpt} />}
      {vue === "liquidations" && <Liquidations year={year} canLiquidate={enabled && !isCpt} />}
      {vue === "mandats" && <Mandats year={year} isOrd={isOrd} isCpt={isCpt} />}
      {vue === "situation" && <Situation exec={exec} year={year} canAdd={can(staff, ["admin", "direction"])} />}
      {vue === "comptes" && <Comptes exec={exec} year={year} />}
      {vue === "reglages" && <Reglages admin={can(staff, ["admin"])} st={st} />}
    </>
  );

  async function Engagements({ year, lines, canDecide, canCommit }: { year: number; lines: X[]; canDecide: boolean; canCommit: boolean }) {
    const [cms, sup] = await Promise.all([
      q<Cm[]>(supabase.from("budget_commitments").select("id, number, year, object, amount, status, cancel_reason, created_at, line:budget_lines(label, account_prefix), supplier:suppliers(name), liquidations:budget_liquidations(id, amount)").eq("year", year).order("number", { ascending: false })),
      q<{ id: string; name: string }[]>(supabase.from("suppliers").select("id, name").order("name")),
    ]);
    return (
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Table head={["N°", "Ligne", "Objet", "Fournisseur", "Montant", "Liquidé", "État"]} empty="Aucun engagement.">
            {cms.map((c) => (
              <tr key={c.id} data-commitment={c.number} data-status={c.status}>
                <Td className="font-mono">{c.number}/{c.year}</Td><Td className="text-sm">{c.line?.account_prefix} {c.line?.label}</Td><Td>{c.object}</Td><Td className="text-sm">{c.supplier?.name ?? "—"}</Td>
                <Td className="tabular-nums">{fcfa(c.amount)}</Td><Td className="tabular-nums">{fcfa(c.liquidations.reduce((s, l) => s + Number(l.amount), 0))}</Td>
                <Td><Badge tone={C_STATUS[c.status].tone}>{C_STATUS[c.status].label}</Badge>{c.cancel_reason && <div className="text-xs text-muted">{c.cancel_reason}</div>}
                  {c.status === "propose" && canDecide && (
                    <form action={decide.bind(null, c.id)} className="mt-1 flex flex-wrap gap-1" data-decide>
                      <Input name="reason" placeholder="Motif si refus" className="w-36 py-1 text-xs" />
                      <Button name="decision" value="viser" className="px-2 py-1 text-xs">Viser</Button><Button name="decision" value="refuser" variant="ghost" className="px-2 py-1 text-xs">Refuser</Button>
                    </form>)}
                </Td>
              </tr>))}
          </Table>
        </div>
        {canCommit && (
          <Card title="Proposer un engagement">
            <form action={commit} className="flex flex-col gap-3" data-new-commitment>
              <Field label="Ligne budgétaire"><Select name="line_id" required>{lines.map((l) => <option key={l.line_id} value={l.line_id}>{l.account_prefix} {l.label} — disponible {fcfa(l.credits - l.engaged)}</option>)}</Select></Field>
              <Field label="Fournisseur"><Select name="supplier_id" required>{sup.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
              <Field label="Objet"><Input name="object" required placeholder="Réactifs de biochimie, 1er trimestre" /></Field>
              <Field label="Montant (FCFA)"><Input name="amount" type="number" min={1} required /></Field>
              <Button>{isOrd ? "Engager" : "Proposer à l’ordonnateur"}</Button>
            </form>
            <p className="mt-2 text-xs text-muted">Le crédit disponible est contrôlé ; un engagement proposé réserve le crédit jusqu’au visa ou au refus de l’ordonnateur.</p>
          </Card>)}
      </div>
    );
  }

  async function Liquidations({ year, canLiquidate }: { year: number; canLiquidate: boolean }) {
    const [open, liqs] = await Promise.all([
      q<(Cm & { line: { label: string; account_prefix: string } })[]>(supabase.from("budget_commitments").select("id, number, year, object, amount, status, cancel_reason, created_at, line:budget_lines(label, account_prefix), supplier:suppliers(name), liquidations:budget_liquidations(id, amount)").eq("year", year).eq("status", "engage").order("number")),
      q<Lq[]>(supabase.from("budget_liquidations").select("id, amount, invoice_ref, service_done_on, commitment:budget_commitments!inner(number, year, object, supplier:suppliers(name)), mandates:budget_mandates(id, number, status, reject_reason)").eq("commitment.year", year).order("created_at", { ascending: false })),
    ]);
    const prefixes = [...new Set(open.map((c) => c.line.account_prefix))];
    const { data: accs } = prefixes.length ? await supabase.from("accounts").select("number, label").or(prefixes.map((p) => `number.like.${p}*`).join(",")).order("number") : { data: [] };
    return (
      <div className="flex flex-col gap-6">
        {canLiquidate && open.map((c) => {
          const rest = Number(c.amount) - c.liquidations.reduce((s, l) => s + Number(l.amount), 0);
          return (
            <Card key={c.id} title={`Engagement ${c.number}/${c.year} — ${c.object} (${c.supplier?.name ?? ""})`}>
              <form action={liquidate.bind(null, c.id)} className="grid gap-3 sm:grid-cols-6" data-liquidate={c.number}>
                <Field label="Montant liquidé"><Input name="amount" type="number" min={1} max={rest} defaultValue={rest} required /></Field>
                <Field label="Compte" className="sm:col-span-2"><Select name="account">{(accs ?? []).filter((a) => a.number.startsWith(c.line.account_prefix)).map((a) => <option key={a.number} value={a.number}>{a.number} {a.label}</option>)}</Select></Field>
                <Field label="Facture du fournisseur"><Input name="invoice_ref" required /></Field>
                <Field label="Service fait le"><Input name="service_done" type="date" max={todayISO()} defaultValue={todayISO()} required /></Field>
                <div className="flex flex-col justify-end gap-1"><label className="text-xs"><input type="checkbox" name="close" /> Solder l’engagement</label><Button variant="secondary">Liquider</Button></div>
              </form>
              <p className="mt-1 text-xs text-muted">Reste à liquider : {fcfa(rest)}. La liquidation constate la dette envers le fournisseur (écriture comptable de la dépense).</p>
            </Card>);
        })}
        <Table head={["Engagement", "Fournisseur", "Facture", "Service fait", "Montant", "Mandat"]} empty="Aucune liquidation.">
          {liqs.map((l) => {
            const live = l.mandates.find((m) => m.status !== "rejete"), rej = l.mandates.find((m) => m.status === "rejete");
            return (
              <tr key={l.id} data-liquidation={l.invoice_ref}>
                <Td>{l.commitment?.number}/{l.commitment?.year} — {l.commitment?.object}</Td><Td className="text-sm">{l.commitment?.supplier?.name}</Td><Td>{l.invoice_ref}</Td><Td>{dateFr(l.service_done_on)}</Td><Td className="tabular-nums">{fcfa(l.amount)}</Td>
                <Td>{live ? <Badge tone={M_STATUS[live.status].tone}>n° {live.number} · {M_STATUS[live.status].label}</Badge>
                  : <>{rej && <div className="text-xs text-danger">Mandat n° {rej.number} rejeté : {rej.reject_reason}</div>}{isOrd ? <form action={mandate.bind(null, l.id)}><Button className="px-2 py-1 text-xs">Émettre le mandat</Button></form> : <span className="text-xs text-muted">à mandater par l’ordonnateur</span>}</>}</Td>
              </tr>);
          })}
        </Table>
      </div>
    );
  }

  async function Mandats({ year, isOrd, isCpt }: { year: number; isOrd: boolean; isCpt: boolean }) {
    const ms = await q<Mn[]>(supabase.from("budget_mandates").select("id, number, year, amount, status, reject_reason, issued_at, paid_at, liquidation:budget_liquidations(invoice_ref, commitment:budget_commitments(number, object, supplier:suppliers(name)))").eq("year", year).order("number", { ascending: false }));
    return (
      <>
        {isOrd && <Notice tone="info">Les mandats émis sont transmis à l’agent comptable, qui contrôle et paie. L’ordonnateur ne paie pas.</Notice>}
        <Table head={["Mandat", "Objet", "Fournisseur", "Montant", "Émis le", "État", "Agent comptable"]} empty="Aucun mandat.">
          {ms.map((m) => (
            <tr key={m.id} data-mandate={m.number} data-status={m.status}>
              <Td className="font-mono">{m.number}/{m.year}</Td><Td>{m.liquidation?.commitment?.object} <span className="text-xs text-muted">fact. {m.liquidation?.invoice_ref}</span></Td><Td className="text-sm">{m.liquidation?.commitment?.supplier?.name}</Td>
              <Td className="tabular-nums">{fcfa(m.amount)}</Td><Td>{dateFr(m.issued_at)}</Td>
              <Td><Badge tone={M_STATUS[m.status].tone}>{M_STATUS[m.status].label}</Badge>{m.reject_reason && <div className="text-xs text-danger">{m.reject_reason}</div>}{m.paid_at && <div className="text-xs text-muted">payé le {dateFr(m.paid_at)}</div>}</Td>
              <Td className="min-w-64">
                {isCpt && m.status === "emis" && (
                  <form action={takeCharge.bind(null, m.id)} className="flex flex-wrap gap-1" data-take>
                    <Input name="reason" placeholder="Motif si rejet (pièce manquante…)" className="w-44 py-1 text-xs" />
                    <Button name="decision" value="accepter" className="px-2 py-1 text-xs">Prendre en charge</Button><Button name="decision" value="rejeter" variant="ghost" className="px-2 py-1 text-xs">Rejeter</Button>
                  </form>)}
                {isCpt && m.status === "pris_en_charge" && (
                  <form action={pay.bind(null, m.id)} className="flex flex-wrap gap-1" data-pay>
                    <Select name="method" className="py-1 text-xs"><option value="banque">Virement / chèque</option><option value="especes">Espèces</option><option value="wave">Wave</option><option value="orange_money">Orange Money</option></Select>
                    <Input name="reference" placeholder="Référence" className="w-28 py-1 text-xs" /><Input name="paid_on" type="date" defaultValue={todayISO()} className="py-1 text-xs" />
                    <Button className="px-2 py-1 text-xs">Payer</Button>
                  </form>)}
              </Td>
            </tr>))}
        </Table>
      </>
    );
  }

  function Situation({ exec, year, canAdd }: { exec: X[]; year: number; canAdd: boolean }) {
    const pct = (a: number, b: number) => (b ? `${Math.round((100 * a) / b)} %` : "—");
    return (
      <>
        <Table head={["Ligne", "Section", "Crédits / prévisions", "Engagé", "Liquidé", "Mandaté", "Payé", "Disponible", "Taux"]} empty="Aucune ligne pour l’exercice : ajoutez-les ci-dessous ou dans l’onglet Budget.">
          {exec.map((l) => (
            <tr key={l.line_id} data-exec={l.account_prefix}>
              <Td><span className="font-mono text-xs">{l.account_prefix}</span> {l.label}</Td><Td className="text-sm">{l.kind}</Td><Td className="tabular-nums">{fcfa(l.credits)}</Td>
              {l.kind === "recette" ? <><Td colSpan={4} className="text-sm text-muted">Réalisé (produits constatés) : <b className="tabular-nums">{fcfa(Number(l.realized ?? 0))}</b></Td><Td /><Td>{pct(Number(l.realized ?? 0), l.credits)}</Td></>
                : <><Td className="tabular-nums">{fcfa(l.engaged)}</Td><Td className="tabular-nums">{fcfa(l.liquidated)}</Td><Td className="tabular-nums">{fcfa(l.mandated)}</Td><Td className="tabular-nums">{fcfa(l.paid)}</Td>
                  <Td className={`tabular-nums font-semibold ${l.credits - l.engaged < 0 ? "text-danger" : ""}`} data-dispo={l.credits - l.engaged}>{fcfa(l.credits - l.engaged)}</Td><Td>{pct(l.mandated, l.credits)}</Td></>}
            </tr>))}
        </Table>
        {canAdd && (
          <Card title="Ajouter une ligne au budget" className="mt-6">
            <form action={addBudgetLine} className="grid gap-3 sm:grid-cols-5" data-new-line>
              <input type="hidden" name="year" value={year} />
              <Field label="Compte de la ligne" hint="classe 6 fonctionnement, 2 investissement, 7 recettes"><Input name="prefix" required pattern="[267][0-9]{1,5}" placeholder="6052" /></Field>
              <Field label="Intitulé" className="sm:col-span-2"><Input name="label" required /></Field>
              <Field label="Crédits / prévision (FCFA)"><Input name="amount" type="number" min={0} required /></Field>
              <div className="flex items-end"><Button variant="secondary">Ajouter</Button></div>
            </form>
          </Card>)}
      </>
    );
  }

  async function Comptes({ exec, year }: { exec: X[]; year: number }) {
    const rec = ((await supabase.rpc("pf_reconciliation", { p_year: year })).data ?? {}) as Record<string, number | { number: number; amount: number; status: string; reason: string | null }[]>;
    const n = (k: string) => Number(rec[k] ?? 0);
    const dep = exec.filter((l) => l.kind !== "recette"), recs = exec.filter((l) => l.kind === "recette");
    const tot = (f: (l: X) => number, xs = dep) => xs.reduce((s, l) => s + f(l), 0);
    const ecarts = (rec.ecarts ?? []) as { number: number; amount: number; status: string; reason: string | null }[];
    return (
      <div className="flex flex-col gap-6">
        <Card title={`Compte administratif ${year} (ordonnateur)`}>
          <Table head={["Ligne", "Crédits", "Mandats émis", "Restes à mandater (engagé − mandaté)", "Crédits non consommés"]}>
            {dep.map((l) => <tr key={l.line_id}><Td><span className="font-mono text-xs">{l.account_prefix}</span> {l.label}</Td><Td className="tabular-nums">{fcfa(l.credits)}</Td><Td className="tabular-nums">{fcfa(l.mandated)}</Td><Td className="tabular-nums">{fcfa(l.engaged - l.mandated)}</Td><Td className="tabular-nums">{fcfa(l.credits - l.engaged)}</Td></tr>)}
            <tr className="font-bold"><Td>Total dépenses</Td><Td className="tabular-nums">{fcfa(tot((l) => l.credits))}</Td><Td className="tabular-nums" data-ca-mandats={tot((l) => l.mandated)}>{fcfa(tot((l) => l.mandated))}</Td><Td className="tabular-nums">{fcfa(tot((l) => l.engaged - l.mandated))}</Td><Td className="tabular-nums">{fcfa(tot((l) => l.credits - l.engaged))}</Td></tr>
            {recs.map((l) => <tr key={l.line_id}><Td><span className="font-mono text-xs">{l.account_prefix}</span> {l.label} (recette)</Td><Td className="tabular-nums">{fcfa(l.credits)}</Td><Td className="tabular-nums" colSpan={3}>réalisé {fcfa(Number(l.realized ?? 0))}</Td></tr>)}
          </Table>
        </Card>
        <Card title={`Compte de gestion ${year} (agent comptable)`}>
          <div className="grid gap-4 sm:grid-cols-4">
            <Stat label="Mandats pris en charge" value={<span data-cg-pec={n("pris_en_charge")}>{fcfa(n("pris_en_charge"))}</span>} />
            <Stat label="Mandats payés" value={fcfa(n("payes"))} />
            <Stat label="Restes à payer" value={fcfa(n("restes_a_payer"))} />
            <Stat label="Paiements sans mandat" value={fcfa(n("paiements_hors_mandat"))} hint="dépenses payées hors chaîne (régies, avant activation)" />
          </div>
        </Card>
        <Card title="État de concordance">
          <p className="mb-2 text-sm" data-concordance={n("emis") - n("pris_en_charge")}>Mandats émis par l’ordonnateur : <b>{fcfa(n("emis"))}</b> · pris en charge par le comptable : <b>{fcfa(n("pris_en_charge"))}</b> · écart : <b className={n("emis") - n("pris_en_charge") ? "text-danger" : "text-ok"}>{fcfa(n("emis") - n("pris_en_charge"))}</b></p>
          <Table head={["Mandat", "Montant", "Situation", "Motif"]} empty="Aucun écart : les deux comptabilités concordent.">
            {ecarts.map((e) => <tr key={e.number}><Td>{e.number}/{year}</Td><Td className="tabular-nums">{fcfa(e.amount)}</Td><Td><Badge tone={M_STATUS[e.status].tone}>{M_STATUS[e.status].label}</Badge></Td><Td className="text-sm">{e.reason ?? "—"}</Td></tr>)}
          </Table>
        </Card>
      </div>
    );
  }

  async function Reglages({ admin, st }: { admin: boolean; st: { enabled: boolean; ordonnateurs: string[]; comptables: string[] } | null }) {
    const team = await q<{ id: string; full_name: string; role: string }[]>(supabase.from("profiles").select("id, full_name, role").in("role", ["admin", "direction", "comptable"]).order("full_name"));
    return (
      <Card title="Activation et désignations">
        <form action={savePfSettings} className="flex flex-col gap-4" data-pf-settings>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="enabled" defaultChecked={st?.enabled ?? false} disabled={!admin} /> Activer la chaîne de la dépense publique (établissement public de santé)</label>
          <div className="grid gap-6 sm:grid-cols-2">
            <fieldset><legend className="mb-1 text-sm font-semibold">Ordonnateur et délégués</legend>
              {team.filter((t) => t.role !== "comptable").map((t) => <label key={t.id} className="flex items-center gap-2 text-sm"><input type="checkbox" name="ordonnateurs" value={t.id} defaultChecked={st?.ordonnateurs?.includes(t.id)} disabled={!admin} /> {t.full_name} ({t.role})</label>)}</fieldset>
            <fieldset><legend className="mb-1 text-sm font-semibold">Agent comptable particulier</legend>
              {team.filter((t) => t.role === "comptable").map((t) => <label key={t.id} className="flex items-center gap-2 text-sm"><input type="checkbox" name="comptables" value={t.id} defaultChecked={st?.comptables?.includes(t.id)} disabled={!admin} /> {t.full_name}</label>)}</fieldset>
          </div>
          {admin && <div><Button>Enregistrer</Button></div>}
        </form>
        <p className="mt-3 text-xs text-muted">Séparation des fonctions : une même personne ne peut être à la fois ordonnateur et comptable ; le comptable n’engage, ne liquide ni ne mandate ; l’ordonnateur ne paie pas. Nomenclature des lignes et seuils à arrêter avec le contrôleur financier et l’agent comptable.</p>
      </Card>
    );
  }
}
