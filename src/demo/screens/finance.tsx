"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { ACTS, MONTHS, SERIES, fullName } from "../data";
import { ModuleHead } from "../shell";
import { ago, fcfa, useDemo, type InvLine, type Invoice } from "../store";
import { Badge, Bars, Btn, Donut, Drawer, Field, HBars, Input, Kpi, Modal, Panel, Select, Status, Table, Tabs, cx } from "../ui";
import { PatientBanner, PatientPicker } from "./common";

/* ================================================================ Facturation */
export function Facturation() {
  const sp = useSearchParams();
  const { patient, createInvoice, invoices, toast } = useDemo();
  const [pid, setPid] = useState(sp.get("p") ?? "p1");
  const [lines, setLines] = useState<InvLine[]>([{ label: ACTS[1].label, qty: 1, price: ACTS[1].price }]);
  const [act, setAct] = useState(0);
  const [inv, setInv] = useState<Invoice | null>(null);
  const p = patient(pid);
  const total = lines.reduce((a, l) => a + l.qty * l.price, 0);
  const covered = Math.round((total * (p?.coverageRate ?? 0)) / 100);
  return (
    <>
      <ModuleHead id="facturation" />
      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <div className="flex flex-col gap-5">
          <Panel title="Patient"><PatientPicker onPick={(x) => { setPid(x.id); setInv(null); }} />{p && <div className="mt-3"><PatientBanner p={p} compact /></div>}</Panel>
          <Panel title="Actes et prestations" sub="Nomenclature et tarifs officiels de l'établissement">
            <div className="flex flex-wrap gap-2"><Select value={act} onChange={(e) => setAct(Number(e.target.value))} className="min-w-72 flex-1">{ACTS.map((a, i) => <option key={a.code} value={i}>{a.code} — {a.label} ({fcfa(a.price)})</option>)}</Select><Btn v="soft" onClick={() => setLines([...lines, { label: ACTS[act].label, qty: 1, price: ACTS[act].price }])}>+ Ajouter</Btn></div>
            <table className="mt-4 w-full text-sm"><thead className="text-xs uppercase text-muted"><tr><th className="py-2 text-left">Prestation</th><th className="w-20">Qté</th><th className="text-right">Prix</th><th className="text-right">Montant</th><th /></tr></thead>
              <tbody className="divide-y divide-line">{lines.map((l, i) => <tr key={i}><td className="py-2">{l.label}</td><td><Input type="number" min={1} value={l.qty} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, qty: Number(e.target.value) } : x)))} className="w-16" /></td><td className="text-right tabular-nums">{fcfa(l.price)}</td><td className="text-right font-semibold tabular-nums">{fcfa(l.qty * l.price)}</td><td className="text-right"><button onClick={() => setLines(lines.filter((_, j) => j !== i))} className="px-2 text-danger">✕</button></td></tr>)}</tbody>
            </table>
          </Panel>
        </div>
        <div className="flex flex-col gap-5">
          <Panel title="Répartition automatique">
            <div className="flex flex-col gap-2 text-sm">
              <div className="flex justify-between"><span>Total</span><b className="tabular-nums">{fcfa(total)}</b></div>
              <div className="flex justify-between text-ok"><span>Part {p?.payer} ({p?.coverageRate} %)</span><b className="tabular-nums">− {fcfa(covered)}</b></div>
              <div className="flex justify-between border-t border-line pt-2 text-lg"><span>Reste à payer</span><b className="tabular-nums text-primary">{fcfa(total - covered)}</b></div>
            </div>
            <Btn className="mt-4 w-full" disabled={!lines.length || !p} onClick={() => { const i = createInvoice(pid, lines); setInv(i); toast(`Facture ${i.number} créée. La demande de remboursement est prête pour ${i.payer}.`); }}>Émettre la facture</Btn>
            {inv && <div className="mt-4 rounded-xl border border-ok/30 bg-ok-soft p-3 text-sm"><b className="text-ok">✓ Facture {inv.number}</b><div className="mt-2 flex gap-3"><Link href="/demo/caisse" className="font-semibold text-primary">Encaisser →</Link><Link href="/demo/tiers-payant" className="font-semibold text-primary">Tiers payant →</Link></div></div>}
          </Panel>
          <Panel title="Dernières factures" pad={false}><ul className="divide-y divide-line">{invoices.slice(0, 6).map((i) => { const x = patient(i.patientId); return <li key={i.id} className="flex items-center justify-between px-4 py-2.5 text-sm"><span><b>N° {i.number}</b> · {x ? fullName(x) : ""}<br /><span className="text-xs text-muted">{fcfa(i.total)}</span></span><Status s={i.status} /></li>; })}</ul></Panel>
        </div>
      </div>
    </>
  );
}

/* ================================================================ Caisse */
export function Caisse() {
  const { invoices, patient, pay, toast, online } = useDemo();
  const [sel, setSel] = useState<Invoice | null>(null);
  const [method, setMethod] = useState("Wave");
  const [step, setStep] = useState(0);
  const s = sel ? invoices.find((i) => i.id === sel.id) : undefined;
  const p = s ? patient(s.patientId) : undefined;
  const today = invoices.filter((i) => i.status === "Payée" || i.status === "Partielle");
  const byMethod = ["Espèces", "Wave", "Orange Money", "Carte bancaire"].map((m) => ({ label: m, value: today.filter((i) => i.method === m).reduce((a, i) => a + i.paid, 0) }));
  const doPay = () => { if (!s) return; if (method === "Espèces" || method === "Carte bancaire") { pay(s.id, method); toast(`Encaissé : ${fcfa(s.due)} en ${method.toLowerCase()}. Reçu imprimé.`); setSel(null); return; } setStep(1); setTimeout(() => setStep(2), 1600); };
  return (
    <>
      <ModuleHead id="caisse" />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi label="Encaissé aujourd'hui" value={fcfa(today.reduce((a, i) => a + i.paid, 0))} tone="ok" />
        <Kpi label="Factures à encaisser" value={invoices.filter((i) => i.status === "À payer").length} />
        <Kpi label="Paiements mobiles" value={`${Math.round((byMethod.slice(1, 3).reduce((a, x) => a + x.value, 0) / Math.max(1, byMethod.reduce((a, x) => a + x.value, 0))) * 100)} %`} hint="Wave et Orange Money" />
        <Kpi label="Écart de caisse" value="0 FCFA" hint="clôture d'hier" tone="ok" />
      </div>
      <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
        <Panel title="Factures" pad={false}>
          <Table rows={invoices} onRow={(i) => { if (i.status === "À payer" || i.status === "Partielle") { setSel(i); setStep(0); } }} search={(i) => { const x = patient(i.patientId); return `${i.number} ${x?.firstName} ${x?.lastName}`; }} filters={[{ label: "Statut", options: ["À payer", "Payée", "Partielle", "Prise en charge totale"], get: (i) => i.status }]}
            cols={[{ key: "number", label: "N°", render: (i) => <b>{i.number}</b>, value: (i) => i.number }, { key: "p", label: "Patient", render: (i) => { const x = patient(i.patientId); return x ? fullName(x) : ""; } }, { key: "payer", label: "Payeur" }, { key: "total", label: "Total", render: (i) => fcfa(i.total), align: "right", value: (i) => i.total }, { key: "due", label: "Part patient", render: (i) => <b>{fcfa(i.due)}</b>, align: "right", value: (i) => i.due }, { key: "method", label: "Moyen", render: (i) => i.method ?? "—" }, { key: "status", label: "Statut", render: (i) => <Status s={i.status} /> }]} />
        </Panel>
        <Panel title="Encaissements du jour par moyen"><Donut parts={byMethod} center={fcfa(byMethod.reduce((a, x) => a + x.value, 0)).replace(" FCFA", "")} sub="FCFA" /></Panel>
      </div>
      <Modal open={!!s} onClose={() => setSel(null)} title={s ? `Encaisser la facture ${s.number}` : ""} footer={step === 0 ? <Btn onClick={doPay}>Encaisser {s ? fcfa(s.due) : ""}</Btn> : step === 2 ? <Btn onClick={() => { if (s) pay(s.id, method); toast(`Paiement ${method} confirmé. Reçu envoyé par SMS.`); setSel(null); }}>Terminer</Btn> : undefined}>
        {s && p && <>
          <PatientBanner p={p} compact link={false} />
          <div className="mt-4 text-sm">À payer par le patient : <b className="text-lg text-primary">{fcfa(s.due)}</b> <span className="text-muted">(part {s.payer} : {fcfa(s.covered)})</span></div>
          {step === 0 && <div className="mt-4 grid grid-cols-2 gap-2">{["Wave", "Orange Money", "Espèces", "Carte bancaire"].map((m) => <button key={m} onClick={() => setMethod(m)} className={cx("rounded-xl border-2 px-3 py-3 text-sm font-semibold", method === m ? "border-primary bg-primary-soft" : "border-line")}>{m}</button>)}</div>}
          {step === 1 && <div className="mt-6 text-center text-sm"><div className="mx-auto mb-3 h-10 w-10 animate-spin rounded-full border-4 border-primary border-t-transparent" />Demande de paiement envoyée au {p.phone}. Le patient valide sur son téléphone…</div>}
          {step === 2 && <div className="mt-6 rounded-xl border border-ok/30 bg-ok-soft p-4 text-center text-sm"><div className="text-3xl">✓</div><b className="text-ok">Paiement {method} reçu</b><br />Référence {method === "Wave" ? "WV" : "OM"}-{s.number}-8841</div>}
          {!online && <p className="mt-3 text-xs text-warn">Mode hors ligne : le paiement en espèces reste possible, il sera synchronisé au retour du réseau.</p>}
        </>}
      </Modal>
    </>
  );
}

/* ================================================================ Tiers payant */
export function TiersPayant() {
  const { claims, patient, claimSend, claimFix, toast } = useDemo();
  const [tab, setTab] = useState("toutes");
  const [sel, setSel] = useState<string | null>(null);
  const c = claims.find((x) => x.id === sel);
  const list = claims.filter((x) => tab === "toutes" || x.status === tab);
  const payers = Array.from(new Set(claims.map((x) => x.payer)));
  const sum = (st: string) => claims.filter((x) => x.status === st).reduce((a, x) => a + x.amount, 0);
  return (
    <>
      <ModuleHead id="tiers-payant" actions={<Btn onClick={() => { claims.filter((x) => x.status === "À envoyer").forEach((x) => claimSend(x.id)); toast("Lot de demandes envoyé électroniquement à la SEN-CSU et aux IPM"); }}>Envoyer le lot du jour</Btn>} />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-5">
        <Kpi label="À envoyer" value={fcfa(sum("À envoyer"))} />
        <Kpi label="Envoyées" value={fcfa(sum("Envoyée"))} />
        <Kpi label="Rejetées" value={fcfa(sum("Rejetée"))} tone="danger" />
        <Kpi label="Payées ce mois" value={fcfa(sum("Payée"))} tone="ok" />
        <Kpi label="Délai moyen de paiement" value="38 jours" delta="−51 jours" tone="ok" />
      </div>
      <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
        <div>
          <Tabs value={tab} onChange={setTab} tabs={[{ id: "toutes", label: "Toutes" }, ...(["À envoyer", "Envoyée", "Rejetée", "Acceptée", "Payée"] as const).map((s) => ({ id: s, label: s, count: claims.filter((x) => x.status === s).length }))]} />
          <Panel pad={false} className="mt-4"><Table rows={list} onRow={(x) => setSel(x.id)} cols={[{ key: "id", label: "N°", render: (x) => <span className="font-mono text-xs">{x.id}</span> }, { key: "p", label: "Patient", render: (x) => { const y = patient(x.patientId); return y ? fullName(y) : ""; } }, { key: "payer", label: "Organisme" }, { key: "amount", label: "Montant", render: (x) => fcfa(x.amount), align: "right", value: (x) => x.amount }, { key: "ago", label: "Date", render: (x) => ago(x.ago) }, { key: "status", label: "Statut", render: (x) => <span className="flex flex-col"><Status s={x.status} />{x.reason && <span className="mt-0.5 text-xs text-danger">{x.reason}</span>}</span> }]} /></Panel>
        </div>
        <Panel title="Créances par organisme"><HBars items={payers.map((py) => ({ label: py, value: Math.round(claims.filter((x) => x.payer === py && x.status !== "Payée").reduce((a, x) => a + x.amount, 0) / 1000) }))} unit=" k" /></Panel>
      </div>
      <Drawer open={!!c} onClose={() => setSel(null)} title={c ? `Demande ${c.id}` : ""}>
        {c && <>
          {patient(c.patientId) && <PatientBanner p={patient(c.patientId)!} compact />}
          <div className="my-4 flex items-center gap-2"><Status s={c.status} /><span className="text-sm">{c.payer} · {fcfa(c.amount)}</span></div>
          {c.status === "Rejetée" && <div className="rounded-xl border border-danger/30 bg-danger-soft p-4 text-sm"><b className="text-danger">Motif du rejet :</b> {c.reason}<p className="mt-2 text-muted">Correction guidée : le numéro d&apos;adhérent est relu sur la carte, le justificatif est joint.</p><Btn className="mt-3" onClick={() => { claimFix(c.id); toast("Demande corrigée et renvoyée"); setSel(null); }}>Corriger et renvoyer</Btn></div>}
          {c.status === "À envoyer" && <Btn onClick={() => { claimSend(c.id); toast("Demande envoyée"); setSel(null); }}>Envoyer</Btn>}
          <div className="mt-5 text-xs text-muted">Format électronique conforme SEN-CSU · pièces jointes : facture, ordonnance, résultats.</div>
        </>}
      </Drawer>
    </>
  );
}

/* ================================================================ Gratuités */
export function Gratuites() {
  const plans = [
    { label: "Gratuité des soins des enfants de moins de 5 ans", value: 18.4, n: 2214 },
    { label: "Plan Sésame (60 ans et plus)", value: 11.2, n: 1306 },
    { label: "Césarienne gratuite", value: 9.7, n: 214 },
    { label: "Dialyse (insuffisance rénale chronique)", value: 14.1, n: 96 },
    { label: "Prise en charge des indigents (bourses de sécurité familiale)", value: 6.3, n: 512 },
  ];
  return (
    <>
      <ModuleHead id="gratuites" />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi label="Montant à rembourser par l'État" value={`${plans.reduce((a, p) => a + p.value, 0).toFixed(1).replace(".", ",")} M FCFA`} hint="ce trimestre" />
        <Kpi label="Bénéficiaires" value={plans.reduce((a, p) => a + p.n, 0).toLocaleString("fr-FR")} />
        <Kpi label="Dossiers justifiés à 100 %" value="97 %" tone="ok" />
        <Kpi label="Arriérés de l'État" value="42 M FCFA" tone="warn" hint="suivis par politique" />
      </div>
      <div className="grid gap-6 xl:grid-cols-2">
        <Panel title="Coût par politique de gratuité (M FCFA)"><HBars items={plans.map((p) => ({ label: p.label, value: p.value }))} unit=" M" /></Panel>
        <Panel title="État récapitulatif pour l'Agence de la CSU" pad={false}>
          <Table rows={plans.map((p, i) => ({ ...p, id: String(i) }))} cols={[{ key: "label", label: "Politique" }, { key: "n", label: "Bénéficiaires", align: "right" }, { key: "value", label: "Montant", render: (p) => `${String(p.value).replace(".", ",")} M`, align: "right" }, { key: "s", label: "État", render: () => <Badge tone="ok">prêt à transmettre</Badge> }]} />
        </Panel>
        <Panel title="Évolution mensuelle des actes gratuits (milliers)" className="xl:col-span-2"><Bars values={SERIES.consultations.map((v) => Math.round(v * 0.31) / 10)} labels={MONTHS} highlightLast /></Panel>
      </div>
    </>
  );
}
export const _f = [Field];
