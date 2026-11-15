"use client";
import { useMemo, useState } from "react";
import { MONTHS, SERIES, SERVICES, fullName } from "../data";
import { ACCOUNTS, BUDGET, FORFAITS, GRID_LABEL, RECETTES_BUDGET, TARIFFS, TARIFF_CATS, cashAccount, payerGroup, revenueAccount, type Grid, type Tariff } from "../finance-data";
import { ModuleHead } from "../shell";
import { fcfa, useDemo } from "../store";
import { Badge, Bars, Btn, Donut, Drawer, Field, HBars, Input, KV, Kpi, Lines, Panel, Progress, Select, Status, Table, Tabs, cx } from "../ui";
import { dateOf, rest } from "./finance";

const M = (n: number) => `${(n / 1e6).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} M`;

/* ================================================================ Nomenclature et tarifs */
export function Tarifs() {
  const { toast } = useDemo();
  const [rows, setRows] = useState<Tariff[]>(TARIFFS);
  const [sel, setSel] = useState<string | null>(null);
  const [draft, setDraft] = useState<Record<Grid, number> | null>(null);
  const [sim, setSim] = useState({ code: "TDM", grid: "csu" as Grid, rate: 80 });
  const [tab, setTab] = useState("catalogue");
  const t = rows.find((x) => x.code === sel);
  const st = rows.find((x) => x.code === sim.code)!;
  const price = st[sim.grid];
  const history = [
    { id: "1", date: "02/01/2026", objet: "Revalorisation des journées d'hospitalisation (+10 %)", ref: "Délibération du CA n° 2025-14", by: "Conseil d'administration" },
    { id: "2", date: "15/03/2026", objet: "Alignement sur le panier de soins CSU 2026", ref: "Arrêté ministériel n° 004512", by: "Ministère de la Santé" },
    { id: "3", date: "01/07/2026", objet: "Nouvelle convention IPM (tarifs +15 %)", ref: "Convention IPM 2026-2027", by: "Direction" },
    { id: "4", date: "12/09/2026", objet: "Gratuité des séances de dialyse confirmée", ref: "Circulaire n° 1187", by: "Ministère de la Santé" },
  ];
  return (
    <>
      <ModuleHead id="tarifs" />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi label="Actes dans la nomenclature" value={rows.length} />
        <Kpi label="Grilles tarifaires" value="4" hint="public, CSU, IPM, assurances privées" />
        <Kpi label="Forfaits" value={FORFAITS.length} />
        <Kpi label="Actes gratuits (programmes)" value={rows.filter((x) => x.pub === 0).length} tone="ok" />
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "catalogue", label: "Catalogue des actes" }, { id: "forfaits", label: "Forfaits", count: FORFAITS.length }, { id: "simulateur", label: "Simulateur patient" }, { id: "historique", label: "Historique des tarifs" }]} />
      <div className="mt-5">
        {tab === "catalogue" && <Panel pad={false}><Table rows={rows.map((x) => ({ ...x, id: x.code }))} onRow={(x) => { setSel(x.code); setDraft({ pub: x.pub, csu: x.csu, ipm: x.ipm, prive: x.prive }); }} pageSize={15} search={(x) => `${x.code} ${x.label}`} filters={[{ label: "Catégorie", options: TARIFF_CATS, get: (x) => x.cat }]}
          cols={[{ key: "code", label: "Code", render: (x) => <span className="font-mono text-xs">{x.code}</span> }, { key: "label", label: "Acte", render: (x) => <b>{x.label}</b> }, { key: "cat", label: "Catégorie" }, ...(["pub", "csu", "ipm", "prive"] as Grid[]).map((g) => ({ key: g, label: GRID_LABEL[g].replace("Tarif ", ""), render: (x: Tariff) => x[g] === 0 ? <Badge tone="ok">gratuit</Badge> : fcfa(x[g]), align: "right" as const, value: (x: Tariff) => x[g] }))]} /></Panel>}
        {tab === "forfaits" && <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{FORFAITS.map((f) => <Panel key={f.code} title={f.label} sub={f.code} actions={<b className="whitespace-nowrap text-primary">{f.price ? fcfa(f.price) : "Gratuit"}</b>}><ul className="flex flex-col gap-1.5 text-sm">{f.content.map((c) => <li key={c}>✓ {c}</li>)}</ul></Panel>)}</div>}
        {tab === "simulateur" && <div className="grid gap-6 xl:grid-cols-2">
          <Panel title="Combien va payer le patient ?" sub="Pour répondre au guichet ou au téléphone, avant même la venue du patient">
            <div className="grid gap-3"><Field label="Acte"><Select value={sim.code} onChange={(e) => setSim({ ...sim, code: e.target.value })}>{rows.map((x) => <option key={x.code} value={x.code}>{x.label}</option>)}</Select></Field>
              <div className="grid grid-cols-2 gap-3"><Field label="Couverture"><Select value={sim.grid} onChange={(e) => { const g = e.target.value as Grid; setSim({ ...sim, grid: g, rate: g === "pub" ? 0 : g === "prive" ? 90 : 80 }); }}>{(["pub", "csu", "ipm", "prive"] as Grid[]).map((g) => <option key={g} value={g}>{g === "pub" ? "Sans couverture" : g === "csu" ? "Mutuelle CSU" : g === "ipm" ? "IPM" : "Assurance privée"}</option>)}</Select></Field><Field label="Taux de prise en charge (%)"><Input type="number" value={sim.rate} onChange={(e) => setSim({ ...sim, rate: Number(e.target.value) })} /></Field></div></div>
          </Panel>
          <Panel title="Résultat">
            <div className="grid grid-cols-3 gap-3 text-center"><div className="rounded-xl bg-bg p-4"><div className="text-xs text-muted">Tarif appliqué</div><div className="text-xl font-black">{fcfa(price)}</div></div><div className="rounded-xl bg-ok-soft p-4 text-ok"><div className="text-xs">Payé par l&apos;organisme</div><div className="text-xl font-black">{fcfa(Math.round(price * sim.rate / 100))}</div></div><div className="rounded-xl bg-primary-soft p-4"><div className="text-xs text-muted">À la charge du patient</div><div className="text-xl font-black text-primary">{fcfa(price - Math.round(price * sim.rate / 100))}</div></div></div>
            <Btn v="soft" className="mt-4" onClick={() => toast("Estimation envoyée par SMS au patient")}>Envoyer l&apos;estimation par SMS</Btn>
          </Panel>
        </div>}
        {tab === "historique" && <Panel pad={false} title="Toute modification de tarif est datée, justifiée et tracée"><Table rows={history} cols={[{ key: "date", label: "Date d'effet" }, { key: "objet", label: "Objet", render: (x) => <b>{x.objet}</b> }, { key: "ref", label: "Texte de référence" }, { key: "by", label: "Décision" }]} /></Panel>}
      </div>
      <Drawer open={!!t} onClose={() => setSel(null)} title={t ? `${t.code} — ${t.label}` : ""} footer={t && draft && <Btn onClick={() => { setRows(rows.map((x) => (x.code === t.code ? { ...x, ...draft } : x))); toast("Nouveau tarif enregistré, applicable au 1er du mois prochain après validation du conseil d'administration"); setSel(null); }}>Enregistrer les tarifs</Btn>}>
        {t && draft && <>
          <div className="grid gap-3 sm:grid-cols-2">{(["pub", "csu", "ipm", "prive"] as Grid[]).map((g) => <Field key={g} label={GRID_LABEL[g]}><Input type="number" value={draft[g]} onChange={(e) => setDraft({ ...draft, [g]: Number(e.target.value) })} /></Field>)}</div>
          <div className="mt-4"><Field label="Texte de référence"><Input placeholder="Délibération du CA, arrêté ministériel…" /></Field></div>
          <p className="mt-4 rounded-xl bg-bg p-3 text-xs text-muted">Les factures déjà émises gardent l&apos;ancien tarif. Le nouveau tarif s&apos;applique à partir de sa date d&apos;effet.</p>
        </>}
      </Drawer>
    </>
  );
}

/* ================================================================ Recouvrement */
export function Recouvrement() {
  const { invoices, patient, plans, payPart, createPlan, toast } = useDemo();
  const [tab, setTab] = useState("creances");
  const [state, setState] = useState<Record<string, string>>({});
  const debts = invoices.filter((i) => (i.status === "À payer" || i.status === "Partielle") && rest(i) > 0).map((i) => ({ ...i, st: state[i.id] ?? (plans.some((p) => p.invoiceId === i.id) ? "Échéancier" : i.ago > 30 * 1440 ? "En retard" : "À payer") }));
  const total = debts.reduce((a, i) => a + rest(i), 0);
  const billed90 = invoices.filter((i) => i.status !== "Annulée").reduce((a, i) => a + i.due, 0);
  const paid90 = invoices.reduce((a, i) => a + i.paid, 0);
  const buckets = [0, 0, 0, 0];
  for (const d of debts) buckets[d.ago <= 30 * 1440 ? 0 : d.ago <= 60 * 1440 ? 1 : d.ago <= 90 * 1440 ? 2 : 3] += rest(d);
  return (
    <>
      <ModuleHead id="recouvrement" />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi label="Créances sur les patients" value={fcfa(total)} hint={`${debts.length} facture(s)`} tone="warn" />
        <Kpi label="Taux de recouvrement (part patient)" value={`${Math.round((paid90 / Math.max(1, billed90)) * 100)} %`} delta="+18 points avec le paiement mobile" tone="ok" />
        <Kpi label="Échéanciers en cours" value={plans.length} />
        <Kpi label="Relances SMS ce mois" value={142 + Object.values(state).filter((x) => x === "Relancé").length} />
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "creances", label: "Créances patients", count: debts.length }, { id: "echeanciers", label: "Échéanciers", count: plans.length }, { id: "anciennete", label: "Ancienneté" }]} />
      <div className="mt-5">
        {tab === "creances" && <Panel pad={false}><Table rows={debts} pageSize={12} search={(i) => { const x = patient(i.patientId); return `${i.number} ${x?.firstName} ${x?.lastName} ${x?.phone}`; }} filters={[{ label: "Situation", options: ["À payer", "En retard", "Relancé", "Échéancier", "Irrécouvrable"], get: (i) => i.st }]}
          cols={[{ key: "number", label: "Facture", render: (i) => <b>{i.number}</b> }, { key: "date", label: "Date", render: (i) => dateOf(i.ago), value: (i) => -i.ago }, { key: "p", label: "Patient", render: (i) => { const x = patient(i.patientId); return x ? <span>{fullName(x)}<br /><span className="text-xs text-muted">{x.phone}</span></span> : ""; } }, { key: "rest", label: "Reste dû", render: (i) => <b>{fcfa(rest(i))}</b>, align: "right", value: (i) => rest(i) }, { key: "st", label: "Situation", render: (i) => <Status s={i.st} /> },
            { key: "a", label: "Actions", render: (i) => <span className="flex flex-wrap gap-1"><Btn sm v="soft" onClick={(e) => { e.stopPropagation(); setState({ ...state, [i.id]: "Relancé" }); toast("Rappel envoyé par SMS avec un lien de paiement Wave / Orange Money"); }}>Relancer</Btn>{i.st !== "Échéancier" && <Btn sm v="soft" onClick={(e) => { e.stopPropagation(); createPlan(i.id, 3); toast("Échéancier en 3 mensualités proposé au patient"); }}>Échéancier</Btn>}<Btn sm v="ghost" onClick={(e) => { e.stopPropagation(); setState({ ...state, [i.id]: "Irrécouvrable" }); toast("Dossier transmis au service social pour enquête, puis passage en irrécouvrable si confirmé"); }}>Service social</Btn></span> }]} /></Panel>}
        {tab === "echeanciers" && <div className="grid gap-4 lg:grid-cols-2">{plans.map((pl) => { const p = patient(pl.patientId); const inv = invoices.find((i) => i.id === pl.invoiceId); const done = pl.parts.filter((x) => x.paid).length; return <Panel key={pl.id} title={p ? fullName(p) : ""} sub={`Facture ${inv?.number} · ${fcfa(pl.total)} en ${pl.parts.length} fois`} actions={<Badge tone={done === pl.parts.length ? "ok" : "violet"}>{done} / {pl.parts.length}</Badge>}><Progress value={(done / pl.parts.length) * 100} tone="ok" /><ul className="mt-3 divide-y divide-line text-sm">{pl.parts.map((x, k) => <li key={k} className="flex items-center justify-between py-2"><span>Échéance du {x.label}</span><span className="flex items-center gap-2"><b>{fcfa(x.amount)}</b>{x.paid ? <Badge tone="ok">payée</Badge> : <Btn sm onClick={() => { payPart(pl.id, k, "Wave"); toast(`Échéance de ${fcfa(x.amount)} payée par Wave`); }}>Encaisser (Wave)</Btn>}</span></li>)}</ul></Panel>; })}{plans.length === 0 && <p className="text-sm text-muted">Aucun échéancier.</p>}</div>}
        {tab === "anciennete" && <div className="grid gap-6 xl:grid-cols-2"><Panel title="Créances patients par ancienneté"><HBars items={["0 à 30 jours", "31 à 60 jours", "61 à 90 jours", "plus de 90 jours"].map((label, k) => ({ label, value: Math.round(buckets[k] / 1000), tone: k === 3 ? "danger" as const : k === 2 ? "warn" as const : undefined }))} unit=" k" /></Panel><Panel title="Politique de recouvrement"><ol className="flex flex-col gap-2 text-sm">{["J+0 : reçu et lien de paiement envoyés par SMS", "J+7 : première relance SMS en français et en wolof", "J+30 : appel du service de recouvrement, proposition d'échéancier", "J+60 : enquête du service social", "J+90 : décision du directeur (abandon ou poursuite)"].map((x, k) => <li key={k} className="rounded-xl bg-bg px-3 py-2">{x}</li>)}</ol></Panel></div>}
      </div>
    </>
  );
}

/* ================================================================ Comptabilité */
type Entry = { id: string; ago: number; piece: string; journal: "Ventes" | "Caisse" | "Banque" | "Opérations diverses"; account: string; label: string; debit: number; credit: number };
function useEntries() {
  const { invoices, payments, claims, credits, deposits } = useDemo();
  return useMemo(() => {
    const e: Entry[] = [];
    let n = 0;
    const add = (ago: number, piece: string, journal: Entry["journal"], account: string, label: string, debit: number, credit: number) => { if (debit || credit) e.push({ id: `E${n++}`, ago, piece, journal, account, label, debit, credit }); };
    for (const i of invoices) {
      if (i.status === "Annulée") continue;
      const lbl = `Facture ${i.number}`;
      add(i.ago, `FA-${i.number}`, "Ventes", "4111", lbl, i.due, 0);
      if (i.covered) add(i.ago, `FA-${i.number}`, "Ventes", i.payer.startsWith("État") ? "4113" : "4112", `${lbl} — ${i.payer}`, i.covered, 0);
      if (i.discount) add(i.ago, `FA-${i.number}`, "Ventes", "7091", `${lbl} — remise`, i.discount, 0);
      add(i.ago, `FA-${i.number}`, "Ventes", revenueAccount(i.kind), lbl, 0, i.total + (i.discount ?? 0));
    }
    for (const p of payments) { add(p.ago, p.receipt, p.method === "Caution" ? "Opérations diverses" : "Caisse", cashAccount(p.method), `Encaissement ${p.method}`, p.amount, 0); add(p.ago, p.receipt, p.method === "Caution" ? "Opérations diverses" : "Caisse", "4111", `Règlement facture`, 0, p.amount); }
    for (const d of deposits) { add(d.ago, `CA-${d.id}`, "Caisse", cashAccount(d.method), `Caution reçue (${d.method})`, d.amount, 0); add(d.ago, `CA-${d.id}`, "Caisse", "4191", "Caution reçue", 0, d.amount); }
    for (const c of claims.filter((x) => x.status === "Payée")) { add(Math.max(0, c.ago - 40 * 1440), `VIR-${c.id}`, "Banque", "5211", `Virement ${c.payer}`, c.amount, 0); add(Math.max(0, c.ago - 40 * 1440), `VIR-${c.id}`, "Banque", c.payer.startsWith("État") ? "4113" : "4112", `Virement ${c.payer}`, 0, c.amount); }
    for (const c of credits.filter((x) => x.status !== "À rembourser")) { add(c.ago, `AV-${c.number}`, "Opérations diverses", "7091", `Avoir — ${c.reason}`, c.amount, 0); add(c.ago, `AV-${c.number}`, "Opérations diverses", c.status === "Imputé" ? "4111" : cashAccount(c.method ?? "Espèces"), `Avoir ${c.number}`, 0, c.amount); }
    return e.sort((a, b) => a.ago - b.ago);
  }, [invoices, payments, claims, credits, deposits]);
}
export function Comptabilite() {
  const { toast } = useDemo();
  const entries = useEntries();
  const [tab, setTab] = useState("journal");
  const [acc, setAcc] = useState("4111");
  const balance = Object.keys(ACCOUNTS).map((a) => { const l = entries.filter((x) => x.account === a); const d = l.reduce((s, x) => s + x.debit, 0), c = l.reduce((s, x) => s + x.credit, 0); return { id: a, a, d, c, solde: d - c }; }).filter((x) => x.d || x.c);
  const TD = balance.reduce((s, x) => s + x.d, 0), TC = balance.reduce((s, x) => s + x.c, 0);
  const ledger = entries.filter((x) => x.account === acc).slice().reverse();
  let run = 0;
  const ledgerRows = ledger.map((x) => { run += x.debit - x.credit; return { ...x, run }; }).reverse();
  const produits = ["7061", "7062", "7063", "7064"].map((a) => ({ a, v: balance.find((x) => x.a === a)?.c ?? 0 }));
  const avoirs = balance.find((x) => x.a === "7091")?.d ?? 0;
  return (
    <>
      <ModuleHead id="comptabilite" actions={<Btn v="secondary" onClick={() => toast("Export comptable généré (fichier des écritures et balance au format Excel)")}>Exporter</Btn>} />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi label="Écritures générées automatiquement" value={entries.length.toLocaleString("fr-FR")} hint="aucune saisie manuelle" tone="ok" />
        <Kpi label="Total débit = total crédit" value={TD === TC ? "✓ équilibré" : "✗ écart"} tone={TD === TC ? "ok" : "danger"} hint={fcfa(TD)} />
        <Kpi label="Exécution du budget de dépenses" value={`${Math.round((BUDGET.reduce((s, x) => s + x.engaged, 0) / BUDGET.reduce((s, x) => s + x.voted, 0)) * 100)} %`} hint="engagé / voté au 15 novembre" />
        <Kpi label="Référentiel" value="SYSCOHADA" hint="adapté aux établissements publics de santé" />
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "journal", label: "Journal" }, { id: "grandlivre", label: "Grand livre" }, { id: "balance", label: "Balance" }, { id: "budget", label: "Budget" }, { id: "etats", label: "Compte de résultat" }]} />
      <div className="mt-5">
        {tab === "journal" && <Panel pad={false} title="Écritures générées par la facturation, la caisse et la banque"><Table dense rows={entries} pageSize={18} search={(x) => `${x.piece} ${x.label} ${x.account}`} filters={[{ label: "Journal", options: ["Ventes", "Caisse", "Banque", "Opérations diverses"], get: (x) => x.journal }]}
          cols={[{ key: "date", label: "Date", render: (x) => dateOf(x.ago), value: (x) => -x.ago }, { key: "journal", label: "Journal" }, { key: "piece", label: "Pièce", render: (x) => <span className="font-mono text-xs">{x.piece}</span> }, { key: "account", label: "Compte", render: (x) => <span><b className="font-mono">{x.account}</b> <span className="text-xs text-muted">{ACCOUNTS[x.account]}</span></span> }, { key: "label", label: "Libellé" }, { key: "debit", label: "Débit", render: (x) => x.debit ? fcfa(x.debit) : "", align: "right" }, { key: "credit", label: "Crédit", render: (x) => x.credit ? fcfa(x.credit) : "", align: "right" }]} /></Panel>}
        {tab === "grandlivre" && <Panel pad={false} title="Grand livre" actions={<Select value={acc} onChange={(e) => setAcc(e.target.value)} className="w-auto">{Object.entries(ACCOUNTS).map(([k, v]) => <option key={k} value={k}>{k} — {v}</option>)}</Select>}><Table dense rows={ledgerRows} pageSize={18} cols={[{ key: "date", label: "Date", render: (x) => dateOf(x.ago) }, { key: "piece", label: "Pièce", render: (x) => <span className="font-mono text-xs">{x.piece}</span> }, { key: "label", label: "Libellé" }, { key: "debit", label: "Débit", render: (x) => x.debit ? fcfa(x.debit) : "", align: "right" }, { key: "credit", label: "Crédit", render: (x) => x.credit ? fcfa(x.credit) : "", align: "right" }, { key: "run", label: "Solde", render: (x) => <b>{fcfa(x.run)}</b>, align: "right" }]} /></Panel>}
        {tab === "balance" && <Panel pad={false} title="Balance générale"><Table rows={balance} pageSize={20} cols={[{ key: "a", label: "Compte", render: (x) => <b className="font-mono">{x.a}</b> }, { key: "n", label: "Intitulé", render: (x) => ACCOUNTS[x.a] }, { key: "d", label: "Total débit", render: (x) => fcfa(x.d), align: "right" }, { key: "c", label: "Total crédit", render: (x) => fcfa(x.c), align: "right" }, { key: "solde", label: "Solde", render: (x) => <b className={cx(x.solde < 0 && "text-info")}>{x.solde >= 0 ? `${fcfa(x.solde)} D` : `${fcfa(-x.solde)} C`}</b>, align: "right" }]} />
          <div className="flex justify-end gap-8 border-t border-line px-5 py-3 text-sm"><span>Total débit <b>{fcfa(TD)}</b></span><span>Total crédit <b>{fcfa(TC)}</b></span><Badge tone={TD === TC ? "ok" : "danger"}>{TD === TC ? "✓ balance équilibrée" : "écart"}</Badge></div></Panel>}
        {tab === "budget" && <div className="grid gap-6 xl:grid-cols-2">
          <Panel title="Dépenses (M FCFA)" sub="Voté, engagé, liquidé"><ul className="flex flex-col gap-4">{BUDGET.map((b) => <li key={b.title}><div className="flex justify-between text-sm"><b>{b.title}</b><span className="text-muted">{b.engaged} / {b.voted}</span></div><Progress value={(b.engaged / b.voted) * 100} tone={b.engaged / b.voted > 0.9 ? "danger" : "primary"} /><div className="mt-0.5 text-xs text-muted">Liquidé : {b.paid} M · disponible : {b.voted - b.engaged} M</div></li>)}</ul></Panel>
          <Panel title="Recettes (M FCFA)" sub="Prévu et réalisé"><ul className="flex flex-col gap-4">{RECETTES_BUDGET.map((b) => <li key={b.title}><div className="flex justify-between text-sm"><b>{b.title}</b><span className="text-muted">{b.done} / {b.voted}</span></div><Progress value={(b.done / b.voted) * 100} tone="ok" /></li>)}</ul><p className="mt-4 text-xs text-muted">Un engagement de dépense est refusé automatiquement si la ligne budgétaire n&apos;a plus de crédit disponible.</p></Panel>
        </div>}
        {tab === "etats" && <div className="grid gap-6 xl:grid-cols-2">
          <Panel title="Produits de l'activité (période de démonstration)"><ul className="divide-y divide-line text-sm">{produits.map((x) => <li key={x.a} className="flex justify-between py-2"><span>{x.a} — {ACCOUNTS[x.a]}</span><b>{fcfa(x.v)}</b></li>)}<li className="flex justify-between py-2 text-danger"><span>7091 — Rabais et avoirs</span><b>− {fcfa(avoirs)}</b></li><li className="flex justify-between py-2 text-base"><b>Chiffre d&apos;affaires net</b><b className="text-primary">{fcfa(produits.reduce((s, x) => s + x.v, 0) - avoirs)}</b></li></ul></Panel>
          <Panel title="Compte de résultat annuel simplifié (M FCFA)"><ul className="divide-y divide-line text-sm">{[["Prestations aux patients et organismes", 3166], ["Subvention de l'État", 1780], ["Compensation des gratuités", 318], ["Partenaires", 241]].map(([l, v]) => <li key={l} className="flex justify-between py-2"><span>{l}</span><b>{v}</b></li>)}<li className="flex justify-between py-2"><b>Total des produits</b><b>5 505</b></li>{BUDGET.slice(0, 4).map((b) => <li key={b.title} className="flex justify-between py-2 text-muted"><span>{b.title.split(" — ")[1]}</span><span>− {b.paid}</span></li>)}<li className="flex justify-between py-2"><b>Résultat d&apos;exploitation</b><b className="text-ok">+ 2 212</b></li></ul><p className="mt-2 text-xs text-muted">Avant amortissements et investissements.</p></Panel>
        </div>}
      </div>
    </>
  );
}

/* ================================================================ Trésorerie */
export function Tresorerie() {
  const { toast, payments, cash } = useDemo();
  const entries = useEntries();
  const BASE: Record<string, number> = { "5211": 412_600_000, "5711": 50_000, "5851": 1_250_000, "5852": 840_000, "5853": 120_000 };
  const [moves, setMoves] = useState<{ id: string; from: string; amount: number; t: string }[]>([]);
  const flow = (a: string) => entries.filter((x) => x.account === a).reduce((s, x) => s + x.debit - x.credit, 0);
  const recent = (m: string) => payments.filter((p) => p.method === m && p.ago <= 2 * 1440).reduce((t, p) => t + p.amount, 0);
  const soldeOf = (a: string) => a === "5211" ? BASE[a] + flow(a) : a === "5711" ? cash.float + payments.filter((p) => p.method === "Espèces" && p.ago <= cash.openedAgo).reduce((t, p) => t + p.amount, 0) : BASE[a] + recent(a === "5851" ? "Wave" : a === "5852" ? "Orange Money" : "Carte bancaire");
  const out = (a: string) => moves.filter((m) => m.from === a).reduce((s, m) => s + m.amount, 0);
  const into = moves.reduce((s, m) => s + m.amount, 0);
  const accounts = ["5211", "5711", "5851", "5852", "5853"].map((a) => ({ id: a, a, name: { "5211": "Compte au Trésor public", "5711": "Caisse principale", "5851": "Compte marchand Wave", "5852": "Compte marchand Orange Money", "5853": "Cartes bancaires (TPE)" }[a]!, solde: soldeOf(a) - out(a) + (a === "5211" ? into : 0) }));
  const total = accounts.reduce((s, x) => s + x.solde, 0);
  const W = ["S47", "S48", "S49", "S50", "S51", "S52", "S1", "S2", "S3", "S4", "S5", "S6", "S7"];
  const enc = [118, 121, 116, 130, 112, 96, 134, 125, 122, 128, 119, 131, 126];
  const dec = [98, 104, 162, 101, 99, 171, 103, 97, 164, 100, 102, 168, 99];
  let s0 = total / 1e6;
  const proj = W.map((_, k) => (s0 += enc[k] - dec[k]));
  return (
    <>
      <ModuleHead id="tresorerie" />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi label="Trésorerie disponible" value={`${M(total)} FCFA`} tone="ok" />
        <Kpi label="Jours de dépenses couverts" value={`${Math.round(total / 14_200_000)} jours`} hint="sur la base de 14,2 M FCFA par jour" />
        <Kpi label="Créances à encaisser (organismes)" value="612 M FCFA" />
        <Kpi label="Prochaine paie" value="28/11 · 412 M FCFA" tone="warn" />
      </div>
      <div className="grid gap-6 xl:grid-cols-[1fr_400px]">
        <Panel title="Comptes de trésorerie" pad={false}><Table rows={accounts} cols={[{ key: "a", label: "Compte", render: (x) => <b className="font-mono">{x.a}</b> }, { key: "name", label: "Intitulé", render: (x) => <b>{x.name}</b> }, { key: "solde", label: "Solde", render: (x) => <b>{fcfa(x.solde)}</b>, align: "right", value: (x) => x.solde }, { key: "act", label: "", render: (x) => x.a !== "5211" && x.solde > 0 ? <Btn sm v="soft" onClick={() => { setMoves([...moves, { id: String(moves.length), from: x.a, amount: x.solde - (x.a === "5711" ? 50000 : 0), t: "à l'instant" }]); toast(`Reversement de ${fcfa(x.solde - (x.a === "5711" ? 50000 : 0))} vers le compte au Trésor : écriture passée`); }}>Reverser au Trésor</Btn> : null }]} /></Panel>
        <Panel title="Règles de gestion"><ul className="flex flex-col gap-2 text-sm"><li className="rounded-xl bg-bg px-3 py-2">Espèces versées à la banque chaque jour, fond de caisse conservé</li><li className="rounded-xl bg-bg px-3 py-2">Comptes Wave et Orange Money reversés au-delà de 1 M FCFA</li><li className="rounded-xl bg-bg px-3 py-2">Rapprochement bancaire automatique chaque matin</li>{accounts.filter((x) => (x.a === "5851" || x.a === "5852") && x.solde > 1_000_000).map((x) => <li key={x.a} className="rounded-xl bg-warn-soft px-3 py-2 text-warn">⚠ {x.name} au-dessus du plafond : reversement conseillé</li>)}</ul></Panel>
        <Panel title="Prévision de trésorerie sur 13 semaines (M FCFA)" className="xl:col-span-2"><Lines labels={W} series={[{ name: "Encaissements prévus", values: enc }, { name: "Décaissements prévus (paie en fin de mois)", values: dec }]} /><div className="mt-4"><Lines labels={W} series={[{ name: "Solde prévisionnel", values: proj.map((v) => Math.round(v)) }]} height={140} /></div></Panel>
      </div>
    </>
  );
}

/* ================================================================ Pilotage financier */
export function PilotageFinancier() {
  const { invoices, payments } = useDemo();
  const live = invoices.filter((i) => i.status !== "Annulée");
  const tot = Math.max(1, live.reduce((s, i) => s + i.total, 0));
  const pct = (v: number) => Math.round((v / tot) * 100);
  const groups = ["SEN-CSU (mutuelles)", "IPM", "Assurances privées", "État (gratuités)", "Patients"];
  const byGroup = groups.map((g) => ({ label: g, value: pct(live.reduce((s, i) => s + (payerGroup(i.payer) === g ? i.covered : 0) + (g === "Patients" ? i.due : 0), 0)) }));
  const bySvc = SERVICES.map((s) => ({ label: s.name, value: pct(live.filter((i) => i.service === s.id).reduce((a, i) => a + i.total, 0)) })).filter((x) => x.value).sort((a, b) => b.value - a.value);
  const ptot = Math.max(1, payments.reduce((s, p) => s + p.amount, 0));
  const byMethod = ["Espèces", "Wave", "Orange Money", "Carte bancaire", "Caution"].map((m) => ({ label: m, value: Math.round((payments.filter((p) => p.method === m).reduce((s, p) => s + p.amount, 0) / ptot) * 100) }));
  const mobile = byMethod[1].value + byMethod[2].value;
  const month = SERIES.recettes[11];
  return (
    <>
      <ModuleHead id="pilotage-financier" />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-6">
        <Kpi label="Facturé ce mois-ci" value={`${month} M FCFA`} spark={SERIES.recettes} delta="+3 % sur un an" tone="ok" />
        <Kpi label="Encaissé ce mois-ci" value={`${Math.round(month * 0.87)} M FCFA`} hint="patients et organismes" />
        <Kpi label="Taux d'encaissement" value="87 %" delta="+12 points" tone="ok" />
        <Kpi label="Créances sur organismes" value="612 M FCFA" tone="warn" hint="dont 96 M de plus de 90 jours" />
        <Kpi label="Créances sur patients" value="38 M FCFA" tone="warn" />
        <Kpi label="Délai moyen d'encaissement" value="27 jours" delta="−19 jours" tone="ok" />
      </div>
      <div className="grid gap-6 xl:grid-cols-3">
        <Panel title="Recettes mensuelles (M FCFA)" className="xl:col-span-2"><Bars values={SERIES.recettes} labels={MONTHS} highlightLast /></Panel>
        <Panel title="Qui paie ? (part du montant facturé)"><Donut parts={byGroup} center={`${byGroup[0].value + byGroup[1].value + byGroup[2].value + byGroup[3].value} %`} sub="payés par un organisme" /></Panel>
        <Panel title="Part de chaque service dans la facturation (%)" className="xl:col-span-2"><HBars items={bySvc} unit=" %" /></Panel>
        <Panel title="Moyens de paiement des patients"><Donut parts={byMethod.filter((x) => x.value)} center={`${mobile} %`} sub="paiement mobile" /></Panel>
        <Panel title="Alertes financières" className="xl:col-span-3"><div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">{[["danger", "Créances IPM au-delà de 90 jours", "Relance automatique envoyée, rendez-vous à fixer avec les IPM concernées."], ["warn", "Titre 2 (médicaments) engagé à 85 %", "Prévoir un virement de crédits avant le 15 décembre."], ["warn", "Coût réel d'une césarienne : 212 000 FCFA", "Compensation de l'État : 85 000 FCFA. Dossier à présenter au Ministère."], ["ok", `Paiement mobile : ${mobile} % des paiements`, "Recouvrement de la part patient en hausse de 18 points."]].map(([t, h, d]) => <div key={h} className={cx("rounded-xl border p-3 text-sm", t === "danger" ? "border-danger/30 bg-danger-soft" : t === "warn" ? "border-warn/40 bg-warn-soft" : "border-ok/30 bg-ok-soft")}><b className={t === "danger" ? "text-danger" : t === "warn" ? "text-warn" : "text-ok"}>{h}</b><p className="mt-1 text-muted">{d}</p></div>)}</div></Panel>
      </div>
    </>
  );
}
export const _f2 = [KV, Status, Input, fcfa, M, rest];
