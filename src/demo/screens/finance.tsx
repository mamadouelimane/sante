"use client";
import { Arrieres, Justificatifs } from "./deep8";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { DRUGS, LAB_TESTS, MONTHS, SERIES, SERVICES, fullName, type Patient, type ServiceId } from "../data";
import { CONVENTIONS, FORFAITS, GRID_LABEL, TARIFFS, TARIFF_CATS, gridOf, payerGroup } from "../finance-data";
import { ModuleHead } from "../shell";
import { ago, fcfa, useDemo, type Bed, type InvLine, type Invoice, type Payment } from "../store";
import { Badge, Bars, Btn, Donut, Drawer, Field, HBars, Input, KV, Kpi, Modal, Panel, Progress, Select, Status, Table, Tabs, Textarea, cx } from "../ui";
import { PatientBanner, PatientPicker } from "./common";

/* ================================================================ outils */
export const dateOf = (min: number) => { const d = new Date(Date.UTC(2026, 10, 15, 22, 0) - min * 60000); return `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${d.getUTCFullYear()}`; };
export const rest = (i: Invoice) => Math.max(0, i.due - i.paid);
export const printDoc = () => { document.body.classList.add("print-doc"); window.print(); setTimeout(() => document.body.classList.remove("print-doc"), 500); };
const METHODS = ["Espèces", "Wave", "Orange Money", "Carte bancaire"];
const MCOL: Record<string, string> = { Espèces: "#0b6b55", Wave: "#1d9bf0", "Orange Money": "#f28c28", "Carte bancaire": "#7a5bc4", Caution: "#8a6d3b", Virement: "#5b6862" };

export function QR({ seed }: { seed: string }) {
  let h = 0; for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const N = 21, cells: [number, number][] = [];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { h = (h * 1103515245 + 12345) >>> 0; const finder = (x < 7 && y < 7) || (x > 13 && y < 7) || (x < 7 && y > 13); if (!finder && (h >> 16) % 2) cells.push([x, y]); }
  const F = ({ x, y }: { x: number; y: number }) => <g><rect x={x} y={y} width="7" height="7" fill="#000" /><rect x={x + 1} y={y + 1} width="5" height="5" fill="#fff" /><rect x={x + 2} y={y + 2} width="3" height="3" fill="#000" /></g>;
  return <svg viewBox="-1 -1 23 23" className="h-20 w-20" aria-label="Code de vérification"><rect x="-1" y="-1" width="23" height="23" fill="#fff" />{cells.map(([x, y]) => <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill="#000" />)}<F x={0} y={0} /><F x={14} y={0} /><F x={0} y={14} /></svg>;
}

export function DocSheet({ title, number, date, p, lines, total, covered, due, paid, payer, discount, discountReason, extra, footer }: { title: string; number: string; date: string; p: Patient; lines: InvLine[]; total: number; covered: number; due: number; paid?: number; payer: string; discount?: number; discountReason?: string; extra?: React.ReactNode; footer?: string }) {
  return (
    <div className="demo-doc rounded-xl border border-line bg-white p-6 text-[13px] text-ink shadow-sm">
      <div className="flex items-start justify-between gap-4 border-b-2 border-primary pb-4">
        <div><div className="text-lg font-black text-primary">Centre hospitalier de démonstration</div><div className="text-xs text-muted">Établissement public de santé · Dakar, Sénégal<br />NINEA 0000000 2G3 · Tél. 33 800 00 00</div></div>
        <div className="text-right"><div className="text-xl font-black uppercase">{title}</div><div className="font-mono">N° {number}</div><div className="text-xs text-muted">du {date}</div></div>
      </div>
      <div className="grid grid-cols-2 gap-4 py-4">
        <div><div className="text-[11px] font-bold uppercase text-muted">Patient</div><b>{fullName(p)}</b><br />IPP {p.ipp} · {p.age} ans<br />{p.quartier}, {p.region} · {p.phone}</div>
        <div><div className="text-[11px] font-bold uppercase text-muted">Prise en charge</div><b>{payer}</b><br />Taux : {p.coverageRate} %<br />Grille : {GRID_LABEL[gridOf(payer)]}</div>
      </div>
      <table className="w-full">
        <thead><tr className="border-y border-line bg-bg text-left text-[11px] uppercase text-muted"><th className="px-2 py-1.5">Désignation</th><th className="px-2 py-1.5 text-right">Qté</th><th className="px-2 py-1.5 text-right">P.U.</th><th className="px-2 py-1.5 text-right">Montant</th></tr></thead>
        <tbody>{lines.map((l, i) => <tr key={i} className="border-b border-line/70"><td className="px-2 py-1.5">{l.label}</td><td className="px-2 py-1.5 text-right">{l.qty}</td><td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums">{fcfa(l.price)}</td><td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums">{fcfa(l.qty * l.price)}</td></tr>)}</tbody>
      </table>
      <div className="mt-4 flex items-end justify-between gap-6">
        <div className="flex items-end gap-3"><QR seed={number} /><div className="text-[11px] text-muted">Scannez pour vérifier<br />l&apos;authenticité du document<br />et payer en ligne.</div></div>
        <div className="w-72 text-sm">
          {!!discount && <div className="flex justify-between py-0.5"><span>Remise ({discountReason})</span><span className="tabular-nums">− {fcfa(discount)}</span></div>}
          <div className="flex justify-between py-0.5"><span>Total</span><b className="tabular-nums">{fcfa(total)}</b></div>
          <div className="flex justify-between py-0.5 text-ok"><span>Part {payer.length > 26 ? "organisme" : payer}</span><span className="tabular-nums">− {fcfa(covered)}</span></div>
          <div className="flex justify-between border-t border-line py-1"><span>Part patient</span><b className="tabular-nums">{fcfa(due)}</b></div>
          {paid !== undefined && <><div className="flex justify-between py-0.5"><span>Déjà payé</span><span className="tabular-nums">{fcfa(paid)}</span></div><div className="flex justify-between rounded bg-primary-soft px-2 py-1.5 text-base"><b>Reste à payer</b><b className="tabular-nums text-primary">{fcfa(Math.max(0, due - paid))}</b></div></>}
        </div>
      </div>
      {extra}
      <div className="mt-5 border-t border-line pt-2 text-[10px] text-muted">{footer ?? "Arrêtée à la somme indiquée. Paiement accepté en espèces, Wave, Orange Money ou carte bancaire. Document généré par Gravity Santé — démonstration, données fictives."}</div>
    </div>
  );
}
export function InvoiceDoc({ inv }: { inv: Invoice }) {
  const { patient } = useDemo();
  const p = patient(inv.patientId);
  if (!p) return null;
  return <DocSheet title={inv.status === "Annulée" ? "Facture annulée" : "Facture"} number={String(inv.number)} date={dateOf(inv.ago)} p={p} lines={inv.lines} total={inv.total} covered={inv.covered} due={inv.due} paid={inv.paid} payer={inv.payer} discount={inv.discount} discountReason={inv.discountReason} />;
}
export function ReceiptDoc({ pay }: { pay: Payment }) {
  const { invoices, patient } = useDemo();
  const inv = invoices.find((i) => i.id === pay.invoiceId);
  const p = inv ? patient(inv.patientId) : undefined;
  if (!inv || !p) return null;
  return (
    <div className="demo-doc mx-auto max-w-sm rounded-xl border border-line bg-white p-5 font-mono text-[12px] shadow-sm">
      <div className="text-center"><b className="text-sm">CENTRE HOSPITALIER DE DÉMONSTRATION</b><br />Dakar · Tél. 33 800 00 00<br />────────────────────────</div>
      <div className="mt-2 text-center text-base font-black">REÇU {pay.receipt}</div>
      <div className="mt-2">Date : {dateOf(pay.ago)}<br />Patient : {fullName(p)}<br />IPP : {p.ipp}<br />Facture : {inv.number}<br />Caissier : {pay.cashier}</div>
      <div className="my-2">────────────────────────</div>
      <div className="flex justify-between"><span>Montant payé</span><b>{fcfa(pay.amount)}</b></div>
      <div className="flex justify-between"><span>Moyen</span><span>{pay.method}</span></div>
      <div className="flex justify-between"><span>Reste dû</span><span>{fcfa(rest(inv))}</span></div>
      <div className="mt-3 flex justify-center"><QR seed={pay.receipt} /></div>
      <div className="mt-2 text-center text-[10px]">Merci. Reçu également envoyé par SMS au {p.phone}.</div>
    </div>
  );
}

/* ================================================================ stays */
export function stayLines(b: Bed, d: { rx: ReturnType<typeof useDemo>["rx"]; labs: ReturnType<typeof useDemo>["labs"]; surgeries: ReturnType<typeof useDemo>["surgeries"] }, payer: string): InvLine[] {
  const g = gridOf(payer);
  const t = (code: string) => TARIFFS.find((x) => x.code === code)![g];
  const days = Math.max(1, b.days ?? 1);
  const lines: InvLine[] = [{ label: TARIFFS.find((x) => x.code === (b.service === "rea" ? "JREA" : b.service === "neo" ? "JNEO" : "JH"))!.label, qty: days, price: t(b.service === "rea" ? "JREA" : b.service === "neo" ? "JNEO" : "JH") }, { label: "Soins infirmiers (forfait journalier)", qty: days, price: 2500 }];
  const pharm = d.rx.filter((r) => r.patientId === b.patientId).flatMap((r) => r.lines).reduce((s, l) => s + l.qty * (DRUGS.find((x) => x.code === l.drug)?.price ?? 0), 0);
  lines.push({ label: "Médicaments et consommables (pharmacie)", qty: 1, price: pharm || days * 3500 });
  const labs = d.labs.filter((l) => l.patientId === b.patientId).flatMap((l) => l.tests);
  for (const c of labs) { const x = LAB_TESTS.find((y) => y.code === c); if (x) lines.push({ label: x.name, qty: 1, price: x.price }); }
  if (!labs.length) lines.push({ label: "Numération formule sanguine", qty: 1, price: t("NFS") }, { label: "Créatinine", qty: 1, price: t("CREA") });
  const s = d.surgeries.find((x) => x.patientId === b.patientId);
  if (s) { const tt = TARIFFS.find((x) => x.label.toLowerCase().startsWith(s.procedure.toLowerCase().slice(0, 8))); lines.push({ label: s.procedure, qty: 1, price: tt ? tt[g] : 200000 }, { label: "Anesthésie générale (forfait)", qty: 1, price: t("ANES") }); }
  return lines;
}

/* ================================================================ Facturation */
function NewInvoice({ initial }: { initial: string }) {
  const { patient, createInvoiceFull, deposits, toast } = useDemo();
  const [pid, setPid] = useState(initial);
  const p = patient(pid);
  const grid = gridOf(p?.payer ?? "Patient");
  const [lines, setLines] = useState<InvLine[]>([{ label: "Consultation spécialisée", qty: 1, price: 10000 }]);
  const [cat, setCat] = useState("Consultations");
  const [q, setQ] = useState("");
  const [kind, setKind] = useState<Invoice["kind"]>("Consultation");
  const [service, setService] = useState<ServiceId>("med");
  const [disc, setDisc] = useState(0);
  const [discReason, setDiscReason] = useState("");
  const [useDep, setUseDep] = useState(true);
  const [done, setDone] = useState<Invoice | null>(null);
  const dep = deposits.find((x) => x.patientId === pid && x.status === "Disponible");
  const gross = lines.reduce((a, l) => a + l.qty * l.price, 0);
  const net = Math.max(0, gross - disc);
  const covered = Math.round((net * (p?.coverageRate ?? 0)) / 100);
  const due = net - covered;
  const fromDep = dep && useDep ? Math.min(dep.amount, due) : 0;
  const shown = TARIFFS.filter((t) => (q ? `${t.code} ${t.label}`.toLowerCase().includes(q.toLowerCase()) : t.cat === cat));
  if (done) return (
    <div className="grid gap-6 xl:grid-cols-[1fr_320px]">
      <InvoiceDoc inv={done} />
      <Panel title="✓ Facture émise">
        <p className="text-sm text-muted">La demande de remboursement de {fcfa(done.covered)} est prête pour {done.payer}. L&apos;écriture comptable est passée automatiquement.</p>
        <div className="mt-4 flex flex-col gap-2"><Btn onClick={printDoc}>🖨 Imprimer</Btn><Link href="/demo/caisse" className="rounded-lg border border-line px-3.5 py-2 text-center text-sm font-semibold">Encaisser à la caisse →</Link><Link href="/demo/tiers-payant" className="rounded-lg border border-line px-3.5 py-2 text-center text-sm font-semibold">Voir le tiers payant →</Link><Btn v="ghost" onClick={() => { setDone(null); setLines([]); setDisc(0); }}>Nouvelle facture</Btn></div>
      </Panel>
    </div>
  );
  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
      <div className="flex flex-col gap-5">
        <Panel title="Patient et contexte">
          <PatientPicker onPick={(x) => setPid(x.id)} />
          {p && <div className="mt-3"><PatientBanner p={p} compact /></div>}
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <Field label="Type de facture"><Select value={kind} onChange={(e) => setKind(e.target.value as Invoice["kind"])}>{["Consultation", "Examens", "Urgences", "Séjour", "Pharmacie"].map((k) => <option key={k}>{k}</option>)}</Select></Field>
            <Field label="Service"><Select value={service} onChange={(e) => setService(e.target.value as ServiceId)}>{SERVICES.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
            <Field label="Grille tarifaire appliquée"><div className="rounded-lg border border-line bg-bg px-3 py-2 text-sm font-semibold">{GRID_LABEL[grid]}</div></Field>
          </div>
        </Panel>
        <Panel title="Catalogue des actes" sub={`${TARIFFS.length} actes et ${FORFAITS.length} forfaits · le prix suit automatiquement la grille du payeur`}>
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher un acte : scanner, césarienne, NFS…" />
          {!q && <div className="mt-3 flex flex-wrap gap-1.5">{[...TARIFF_CATS, "Forfaits"].map((c) => <button key={c} onClick={() => setCat(c)} className={cx("rounded-full border px-3 py-1 text-xs font-semibold", cat === c ? "border-primary bg-primary text-white" : "border-line hover:bg-bg")}>{c}</button>)}</div>}
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {cat === "Forfaits" && !q ? FORFAITS.map((f) => <button key={f.code} onClick={() => setLines([...lines, { label: f.label, qty: 1, price: f.price }])} className="rounded-xl border border-line p-3 text-left text-sm hover:border-primary hover:bg-primary-soft/40"><div className="flex justify-between gap-2"><b>{f.label}</b><span className="whitespace-nowrap font-semibold">{fcfa(f.price)}</span></div><div className="mt-1 text-xs text-muted">{f.content.join(" · ")}</div></button>)
              : shown.map((t) => <button key={t.code} onClick={() => setLines([...lines, { label: t.label, qty: 1, price: t[grid] }])} className="flex items-center justify-between gap-2 rounded-xl border border-line px-3 py-2 text-left text-sm hover:border-primary hover:bg-primary-soft/40"><span><span className="font-mono text-[11px] text-muted">{t.code}</span> {t.label}</span><b className="whitespace-nowrap">{t[grid] === 0 ? "Gratuit" : fcfa(t[grid])}</b></button>)}
          </div>
        </Panel>
        <Panel title="Lignes de la facture" pad={false}>
          {lines.length === 0 ? <p className="px-5 py-6 text-sm text-muted">Cliquez sur un acte du catalogue pour l&apos;ajouter.</p> :
            <table className="w-full text-sm"><tbody className="divide-y divide-line">{lines.map((l, i) => <tr key={i}><td className="px-5 py-2">{l.label}</td><td className="w-20"><Input type="number" min={1} value={l.qty} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, qty: Math.max(1, Number(e.target.value)) } : x)))} aria-label="Quantité" /></td><td className="whitespace-nowrap px-3 text-right tabular-nums text-muted">× {fcfa(l.price)}</td><td className="whitespace-nowrap px-3 text-right font-semibold tabular-nums">{fcfa(l.qty * l.price)}</td><td className="pr-4 text-right"><button onClick={() => setLines(lines.filter((_, j) => j !== i))} className="text-danger" aria-label="Retirer">✕</button></td></tr>)}</tbody></table>}
        </Panel>
      </div>
      <div className="flex flex-col gap-5">
        <Panel title="Calcul automatique">
          <div className="flex flex-col gap-1.5 text-sm">
            <div className="flex justify-between"><span>Montant brut</span><b className="tabular-nums">{fcfa(gross)}</b></div>
            <div className="mt-2 rounded-xl bg-bg p-3">
              <Field label="Remise ou exonération (FCFA)"><Input type="number" min={0} value={disc} onChange={(e) => setDisc(Math.max(0, Number(e.target.value)))} /></Field>
              {disc > 0 && <div className="mt-2"><Select value={discReason} onChange={(e) => setDiscReason(e.target.value)}><option value="">Motif obligatoire…</option><option>Indigent — enquête sociale</option><option>Personnel de l&apos;hôpital</option><option>Décision du directeur</option><option>Geste commercial — erreur de service</option></Select><p className="mt-1 text-xs text-warn">Au-delà de 25 000 FCFA, validation du directeur requise (tracée).</p></div>}
            </div>
            <div className="flex justify-between"><span>Net à facturer</span><b className="tabular-nums">{fcfa(net)}</b></div>
            <div className="flex justify-between text-ok"><span>Part {p?.payer} ({p?.coverageRate} %)</span><b className="tabular-nums">− {fcfa(covered)}</b></div>
            <div className="flex justify-between"><span>Part patient</span><b className="tabular-nums">{fcfa(due)}</b></div>
            {dep && <label className="mt-1 flex items-center justify-between gap-2 rounded-lg border border-info/30 bg-info-soft px-3 py-2 text-info"><span><input type="checkbox" checked={useDep} onChange={(e) => setUseDep(e.target.checked)} className="mr-2" />Imputer la caution ({fcfa(dep.amount)})</span><b>− {fcfa(fromDep)}</b></label>}
            <div className="mt-1 flex justify-between border-t border-line pt-2 text-lg"><span>Reste à payer</span><b className="tabular-nums text-primary">{fcfa(due - fromDep)}</b></div>
          </div>
          <Btn className="mt-4 w-full" disabled={!lines.length || !p || (disc > 0 && !discReason)} onClick={() => { const inv = createInvoiceFull(pid, lines, { kind, service, discount: disc, discountReason: discReason, useDeposit: useDep }); setDone(inv); toast(`Facture ${inv.number} émise`); }}>Émettre la facture</Btn>
        </Panel>
        <Panel title="Contrôles avant émission"><ul className="flex flex-col gap-1.5 text-sm">{[["Droits du patient vérifiés", !!p && p.coverage !== "Sans couverture"], ["Actes conformes à la nomenclature", true], ["Pas de doublon le même jour", true], ["Remise justifiée", disc === 0 || !!discReason]].map(([l, ok]) => <li key={l as string} className={cx("flex items-center gap-2", ok ? "text-ok" : "text-warn")}>{ok ? "✓" : "⚠"} {l}</li>)}</ul></Panel>
      </div>
    </div>
  );
}

function InvoiceList() {
  const { invoices, patient, addCredit, cancelInvoice, createPlan, payments, toast } = useDemo();
  const [sel, setSel] = useState<string | null>(null);
  const [credit, setCredit] = useState<{ amount: number; reason: string } | null>(null);
  const inv = invoices.find((i) => i.id === sel);
  const pays = payments.filter((x) => x.invoiceId === sel);
  return (
    <>
      <Panel pad={false}>
        <Table rows={invoices} onRow={(i) => setSel(i.id)} pageSize={12} search={(i) => { const x = patient(i.patientId); return `${i.number} ${x?.firstName} ${x?.lastName} ${i.payer}`; }}
          filters={[{ label: "Statut", options: ["À payer", "Partielle", "Payée", "Prise en charge totale", "Annulée"], get: (i) => i.status }, { label: "Type", options: ["Consultation", "Examens", "Urgences", "Séjour", "Pharmacie"], get: (i) => i.kind ?? "" }, { label: "Payeur", options: ["SEN-CSU (mutuelles)", "IPM", "Assurances privées", "État (gratuités)", "Patients"], get: (i) => payerGroup(i.payer) }]}
          cols={[{ key: "number", label: "N°", render: (i) => <b>{i.number}</b>, value: (i) => i.number }, { key: "date", label: "Date", render: (i) => dateOf(i.ago), value: (i) => -i.ago }, { key: "p", label: "Patient", render: (i) => { const x = patient(i.patientId); return x ? fullName(x) : ""; } }, { key: "kind", label: "Type" }, { key: "payer", label: "Payeur" }, { key: "total", label: "Total", render: (i) => fcfa(i.total), align: "right", value: (i) => i.total }, { key: "rest", label: "Reste dû", render: (i) => <b className={cx(rest(i) > 0 && i.status !== "Annulée" && "text-danger")}>{fcfa(i.status === "Annulée" ? 0 : rest(i))}</b>, align: "right", value: (i) => rest(i) }, { key: "status", label: "Statut", render: (i) => <Status s={i.status} /> }]} />
      </Panel>
      <Drawer wide open={!!inv} onClose={() => { setSel(null); setCredit(null); }} title={inv ? `Facture ${inv.number}` : ""} footer={inv && <><Btn v="secondary" onClick={printDoc}>🖨 Imprimer</Btn>{inv.status !== "Annulée" && <Btn v="secondary" onClick={() => setCredit({ amount: Math.min(5000, inv.total), reason: "" })}>Créer un avoir</Btn>}{inv.paid === 0 && inv.status !== "Annulée" && <Btn v="danger" onClick={() => { cancelInvoice(inv.id, "Erreur de saisie"); toast("Facture annulée : motif et auteur tracés, pas de suppression possible"); }}>Annuler</Btn>}{rest(inv) > 0 && inv.status !== "Annulée" && <Btn v="secondary" onClick={() => { createPlan(inv.id, 3); toast("Échéancier en 3 mensualités créé : voir Recouvrement"); }}>Échéancier</Btn>}{rest(inv) > 0 && inv.status !== "Annulée" && <Link href="/demo/caisse" className="rounded-lg bg-primary px-3.5 py-2 text-sm font-semibold text-white">Encaisser</Link>}</>}>
        {inv && <>
          <InvoiceDoc inv={inv} />
          {credit && <div className="mt-4 rounded-xl border border-warn/40 bg-warn-soft p-4"><b className="text-warn">Nouvel avoir sur la facture {inv.number}</b><div className="mt-3 grid gap-3 sm:grid-cols-2"><Field label="Montant"><Input type="number" value={credit.amount} max={inv.total} onChange={(e) => setCredit({ ...credit, amount: Number(e.target.value) })} /></Field><Field label="Motif"><Select value={credit.reason} onChange={(e) => setCredit({ ...credit, reason: e.target.value })}><option value="">Choisir…</option><option>Acte facturé en double</option><option>Examen non réalisé</option><option>Erreur de tarif</option><option>Changement de prise en charge</option></Select></Field></div><Btn className="mt-3" disabled={!credit.reason || credit.amount <= 0} onClick={() => { const c = addCredit(inv.id, credit.amount, credit.reason); toast(`Avoir ${c.number} créé : à rembourser en caisse ou à imputer`); setCredit(null); }}>Créer l&apos;avoir</Btn></div>}
          <h4 className="mb-2 mt-5 font-bold">Historique des paiements</h4>
          {pays.length ? <ul className="divide-y divide-line rounded-xl border border-line text-sm">{pays.map((x) => <li key={x.id} className="flex justify-between px-3 py-2"><span>{dateOf(x.ago)} · reçu {x.receipt} · {x.cashier}</span><span><Badge>{x.method}</Badge> <b>{fcfa(x.amount)}</b></span></li>)}</ul> : <p className="text-sm text-muted">Aucun paiement.</p>}
        </>}
      </Drawer>
    </>
  );
}

function Stays() {
  const d = useDemo();
  const { beds, patient, deposits, addDeposit, createInvoiceFull, discharge, toast } = d;
  const [sel, setSel] = useState<string | null>(null);
  const [depAmount, setDepAmount] = useState(50000);
  const [depMethod, setDepMethod] = useState("Wave");
  const [billed, setBilled] = useState<Invoice | null>(null);
  const occ = beds.filter((b) => b.status === "Occupé" && b.patientId);
  const rows = occ.map((b) => { const p = patient(b.patientId!)!; const lines = stayLines(b, d, p.payer); const total = lines.reduce((a, l) => a + l.qty * l.price, 0); const dep = deposits.filter((x) => x.patientId === p.id && x.status === "Disponible").reduce((a, x) => a + x.amount, 0); return { id: b.id, b, p, lines, total, patientPart: Math.round(total * (100 - p.coverageRate) / 100), dep }; });
  const r = rows.find((x) => x.id === sel);
  return (
    <>
      <div className="mb-5 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi label="Séjours en cours" value={rows.length} />
        <Kpi label="Montant en cours (non facturé)" value={fcfa(rows.reduce((a, x) => a + x.total, 0))} />
        <Kpi label="Cautions disponibles" value={fcfa(rows.reduce((a, x) => a + x.dep, 0))} tone="ok" />
        <Kpi label="Séjours sans caution ni couverture" value={rows.filter((x) => x.p.coverage === "Sans couverture" && !x.dep).length} tone="warn" hint="risque d'impayé" />
      </div>
      <Panel pad={false} title="Comptes des patients hospitalisés" sub="Les actes, médicaments et examens s'ajoutent tout seuls au compte, au fil du séjour">
        <Table rows={rows} onRow={(x) => { setSel(x.id); setBilled(null); }} pageSize={10} search={(x) => `${x.p.firstName} ${x.p.lastName}`} filters={[{ label: "Service", options: SERVICES.map((s) => s.name), get: (x) => SERVICES.find((s) => s.id === x.b.service)?.name ?? "" }]}
          cols={[{ key: "p", label: "Patient", render: (x) => <b>{fullName(x.p)}</b> }, { key: "s", label: "Service · lit", render: (x) => `${SERVICES.find((s) => s.id === x.b.service)?.name} · ${x.b.number}` }, { key: "d", label: "Jours", render: (x) => `J${x.b.days ?? 0}`, value: (x) => x.b.days ?? 0, align: "right" }, { key: "payer", label: "Payeur", render: (x) => x.p.payer }, { key: "total", label: "Compte", render: (x) => fcfa(x.total), align: "right", value: (x) => x.total }, { key: "pp", label: "Part patient", render: (x) => fcfa(x.patientPart), align: "right", value: (x) => x.patientPart }, { key: "dep", label: "Caution", render: (x) => x.dep ? <Badge tone="ok">{fcfa(x.dep)}</Badge> : x.p.coverage === "Sans couverture" ? <Badge tone="warn">aucune</Badge> : <span className="text-muted">—</span>, value: (x) => x.dep }]} />
      </Panel>
      <Drawer wide open={!!r} onClose={() => setSel(null)} title={r ? `Compte de séjour — ${fullName(r.p)}` : ""}>
        {r && (billed ? <><InvoiceDoc inv={billed} /><div className="mt-4 flex flex-wrap gap-2"><Btn onClick={printDoc}>🖨 Imprimer</Btn><Btn v="secondary" onClick={() => { discharge(r.b.id); toast("Sortie enregistrée, lit libéré pour le nettoyage"); setSel(null); }}>Valider la sortie du patient</Btn><Link href="/demo/caisse" className="rounded-lg border border-line px-3.5 py-2 text-sm font-semibold">Encaisser le reste →</Link></div></> : <>
          <PatientBanner p={r.p} compact />
          <table className="mt-4 w-full text-sm"><thead className="text-[11px] uppercase text-muted"><tr><th className="py-1.5 text-left">Élément</th><th className="text-right">Qté</th><th className="text-right">Montant</th></tr></thead><tbody className="divide-y divide-line">{r.lines.map((l, i) => <tr key={i}><td className="py-1.5">{l.label}</td><td className="text-right">{l.qty}</td><td className="whitespace-nowrap text-right tabular-nums">{fcfa(l.qty * l.price)}</td></tr>)}</tbody></table>
          <div className="mt-3"><KV items={[["Total du séjour", <b key="t">{fcfa(r.total)}</b>], [`Part ${r.p.payer}`, fcfa(r.total - r.patientPart)], ["Part patient", fcfa(r.patientPart)], ["Caution disponible", fcfa(r.dep)], ["Reste estimé à la sortie", <b key="r" className="text-primary">{fcfa(Math.max(0, r.patientPart - r.dep))}</b>]]} /></div>
          <div className="mt-5 rounded-xl bg-bg p-4"><b className="text-sm">Encaisser une caution (provision)</b><div className="mt-2 flex flex-wrap items-end gap-2"><Field label="Montant"><Input type="number" value={depAmount} onChange={(e) => setDepAmount(Number(e.target.value))} className="w-36" /></Field><Field label="Moyen"><Select value={depMethod} onChange={(e) => setDepMethod(e.target.value)}>{METHODS.map((m) => <option key={m}>{m}</option>)}</Select></Field><Btn v="soft" onClick={() => { addDeposit(r.p.id, depAmount, depMethod); toast(`Caution de ${fcfa(depAmount)} encaissée, reçu remis`); }}>Encaisser</Btn></div></div>
          <Btn className="mt-5" onClick={() => { const inv = createInvoiceFull(r.p.id, r.lines, { kind: "Séjour", service: r.b.service, useDeposit: true }); setBilled(inv); toast(`Facture de sortie ${inv.number} émise, caution imputée`); }}>Émettre la facture de sortie</Btn>
        </>)}
      </Drawer>
    </>
  );
}

function Quotes() {
  const { quotes, patient, createQuote, quoteToInvoice, toast } = useDemo();
  const [open, setOpen] = useState(false);
  const [pid, setPid] = useState<string | null>(null);
  const [f, setF] = useState("F-APP");
  const [sel, setSel] = useState<string | null>(null);
  const q = quotes.find((x) => x.id === sel);
  const qp = q ? patient(q.patientId) : undefined;
  return (
    <>
      <div className="mb-4 flex justify-end"><Btn onClick={() => setOpen(true)}>+ Nouveau devis</Btn></div>
      <Panel pad={false}><Table rows={quotes} onRow={(x) => setSel(x.id)} cols={[{ key: "number", label: "N°", render: (x) => <b>{x.number}</b> }, { key: "date", label: "Date", render: (x) => dateOf(x.ago) }, { key: "p", label: "Patient", render: (x) => { const y = patient(x.patientId); return y ? fullName(y) : ""; } }, { key: "lines", label: "Objet", render: (x) => x.lines[0]?.label }, { key: "total", label: "Total", render: (x) => fcfa(x.total), align: "right" }, { key: "due", label: "Part patient", render: (x) => fcfa(x.due), align: "right" }, { key: "status", label: "Statut", render: (x) => <Status s={x.status} /> }]} /></Panel>
      <Modal open={open} onClose={() => setOpen(false)} title="Nouveau devis" footer={<Btn disabled={!pid} onClick={() => { const fo = FORFAITS.find((x) => x.code === f)!; const d = createQuote(pid!, [{ label: fo.label, qty: 1, price: fo.price }]); setOpen(false); setSel(d.id); toast(`Devis ${d.number} émis, valable 30 jours`); }}>Émettre le devis</Btn>}>
        <div className="grid gap-3"><Field label="Patient">{pid ? <PatientBanner p={patient(pid)!} compact link={false} /> : <PatientPicker onPick={(x) => setPid(x.id)} />}</Field><Field label="Prestation"><Select value={f} onChange={(e) => setF(e.target.value)}>{FORFAITS.map((x) => <option key={x.code} value={x.code}>{x.label} — {fcfa(x.price)}</option>)}</Select></Field></div>
      </Modal>
      <Drawer wide open={!!q} onClose={() => setSel(null)} title={q ? `Devis ${q.number}` : ""} footer={q && <><Btn v="secondary" onClick={printDoc}>🖨 Imprimer</Btn>{q.status !== "Facturé" && <Btn onClick={() => { const inv = quoteToInvoice(q.id); if (inv) toast(`Devis transformé en facture ${inv.number}`); }}>Transformer en facture</Btn>}</>}>
        {q && qp && <DocSheet title="Devis" number={String(q.number)} date={dateOf(q.ago)} p={qp} lines={q.lines} total={q.total} covered={q.covered} due={q.due} payer={qp.payer} footer="Devis valable 30 jours. Montants estimatifs : la facture finale reprend les actes réellement réalisés." />}
      </Drawer>
    </>
  );
}

function Credits() {
  const { credits, invoices, patient } = useDemo();
  return <Panel pad={false} title="Avoirs (notes de crédit)" sub="Une facture n'est jamais modifiée ni supprimée : on la corrige par un avoir, tracé"><Table rows={credits} cols={[{ key: "number", label: "N°", render: (c) => <b>AV-{c.number}</b> }, { key: "date", label: "Date", render: (c) => dateOf(c.ago) }, { key: "inv", label: "Facture", render: (c) => invoices.find((i) => i.id === c.invoiceId)?.number }, { key: "p", label: "Patient", render: (c) => { const i = invoices.find((x) => x.id === c.invoiceId); const y = i ? patient(i.patientId) : undefined; return y ? fullName(y) : ""; } }, { key: "reason", label: "Motif" }, { key: "amount", label: "Montant", render: (c) => fcfa(c.amount), align: "right" }, { key: "status", label: "Statut", render: (c) => <Status s={c.status} /> }]} /></Panel>;
}

export function Facturation() {
  const sp = useSearchParams();
  const { invoices, quotes, credits, beds } = useDemo();
  const [tab, setTab] = useState(sp.get("tab") ?? "nouvelle");
  useEffect(() => { const t = sp.get("tab"); if (t) setTab(t); }, [sp]);
  return (
    <>
      <ModuleHead id="facturation" />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi label="Facturé ce mois-ci" value={`${SERIES.recettes[11]} M FCFA`} spark={SERIES.recettes} delta="+3 % sur un an" tone="ok" />
        <Kpi label="Factures émises aujourd'hui" value={612 + invoices.filter((i) => i.ago === 0).length} hint="dont part patient encaissée à 91 %" />
        <Kpi label="Délai moyen de facturation" value="0 jour" hint="facture créée à l'acte" tone="ok" />
        <Kpi label="Actes réalisés non facturés" value="0,8 %" delta="−11 points" tone="ok" hint="contrôle croisé dossier / facturation" />
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "nouvelle", label: "Nouvelle facture" }, { id: "factures", label: "Factures", count: invoices.length }, { id: "sejours", label: "Séjours en cours", count: beds.filter((b) => b.status === "Occupé").length }, { id: "devis", label: "Devis", count: quotes.length }, { id: "avoirs", label: "Avoirs", count: credits.length }]} />
      <div className="mt-5">
        {tab === "nouvelle" && <NewInvoice initial={sp.get("p") ?? "p1"} />}
        {tab === "factures" && <InvoiceList />}
        {tab === "sejours" && <Stays />}
        {tab === "devis" && <Quotes />}
        {tab === "avoirs" && <Credits />}
      </div>
    </>
  );
}

/* ================================================================ Caisse */
const DENOMS = [10000, 5000, 2000, 1000, 500, 250, 200, 100, 50, 25];
export function Caisse() {
  const { invoices, patient, payAmount, toast, online, cash, payments, openCash, closeCash, closings, credits, refundCredit, addDeposit } = useDemo();
  const [tab, setTab] = useState("encaisser");
  const [sel, setSel] = useState<string | null>(null);
  const [method, setMethod] = useState("Wave");
  const [amount, setAmount] = useState(0);
  const [given, setGiven] = useState(0);
  const [step, setStep] = useState(0);
  const [receipt, setReceipt] = useState<Payment | null>(null);
  const [count, setCount] = useState<Record<number, number>>({});
  const [newFloat, setNewFloat] = useState(50000);
  const [cashier, setCashier] = useState("Ndèye SECK");
  const [depOpen, setDepOpen] = useState(false);
  const [depP, setDepP] = useState<string | null>(null);
  const s = invoices.find((i) => i.id === sel);
  const p = s ? patient(s.patientId) : undefined;
  const session = payments.filter((x) => x.ago <= cash.openedAgo && x.method !== "Caution");
  const byM = (m: string) => session.filter((x) => x.method === m).reduce((a, x) => a + x.amount, 0);
  const expected = cash.float + byM("Espèces");
  const counted = DENOMS.reduce((a, d) => a + d * (count[d] ?? 0), 0);
  const toCollect = invoices.filter((i) => (i.status === "À payer" || i.status === "Partielle") && rest(i) > 0);
  const start = (i: Invoice) => { setSel(i.id); setStep(0); setAmount(rest(i)); setGiven(0); setReceipt(null); };
  const confirm = () => { if (!s) return; const pay = payAmount(s.id, amount, method); if (pay) { setReceipt(pay); toast(`${fcfa(amount)} encaissés en ${method}`); } };
  const go = () => { if (method === "Wave" || method === "Orange Money") { setStep(1); setTimeout(() => setStep(2), 1500); } else confirm(); };
  return (
    <>
      <ModuleHead id="caisse" actions={<Btn v="secondary" onClick={() => setDepOpen(true)}>+ Encaisser une caution</Btn>} />
      {!cash.open && <div className="mb-5 flex items-center justify-between rounded-xl border border-warn/40 bg-warn-soft px-4 py-3 text-sm text-warn"><span>La caisse est fermée. Ouvrez une session pour encaisser.</span><Btn sm onClick={() => setTab("session")}>Ouvrir la caisse</Btn></div>}
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-5">
        <Kpi label="Encaissé dans la session" value={fcfa(session.reduce((a, x) => a + x.amount, 0))} tone="ok" hint={`${session.length} opération(s) · ${cash.cashier}`} />
        <Kpi label="Espèces attendues en caisse" value={fcfa(expected)} hint={`dont fond de caisse ${fcfa(cash.float)}`} />
        <Kpi label="Wave + Orange Money" value={fcfa(byM("Wave") + byM("Orange Money"))} hint="versés sur les comptes marchands" />
        <Kpi label="Factures à encaisser" value={toCollect.length} />
        <Kpi label="Avoirs à rembourser" value={credits.filter((c) => c.status === "À rembourser").length} tone="warn" />
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "encaisser", label: "Encaisser", count: toCollect.length }, { id: "session", label: "Session et clôture" }, { id: "journal", label: "Journal des encaissements", count: payments.length }, { id: "remboursements", label: "Remboursements", count: credits.filter((c) => c.status === "À rembourser").length }]} />
      <div className="mt-5">
        {tab === "encaisser" && <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
          <Panel pad={false} title="Factures en attente de paiement"><Table rows={toCollect} onRow={(i) => cash.open ? start(i) : toast("Ouvrez d'abord la caisse", "warn")} search={(i) => { const x = patient(i.patientId); return `${i.number} ${x?.firstName} ${x?.lastName} ${x?.phone}`; }}
            cols={[{ key: "number", label: "N°", render: (i) => <b>{i.number}</b> }, { key: "date", label: "Date", render: (i) => dateOf(i.ago) }, { key: "p", label: "Patient", render: (i) => { const x = patient(i.patientId); return x ? fullName(x) : ""; } }, { key: "kind", label: "Type" }, { key: "due", label: "Part patient", render: (i) => fcfa(i.due), align: "right" }, { key: "rest", label: "Reste", render: (i) => <b>{fcfa(rest(i))}</b>, align: "right", value: (i) => rest(i) }, { key: "status", label: "Statut", render: (i) => <Status s={i.status} /> }]} /></Panel>
          <Panel title="Encaissements de la session par moyen"><Donut parts={["Espèces", "Wave", "Orange Money", "Carte bancaire"].map((m) => ({ label: m, value: byM(m), color: MCOL[m] }))} center={String(Math.round(session.reduce((a, x) => a + x.amount, 0) / 1000))} sub="milliers FCFA" /></Panel>
        </div>}
        {tab === "session" && <div className="grid gap-6 xl:grid-cols-2">
          {cash.open ? <Panel title={`Session ouverte — ${cash.cashier}`} sub={`Ouverte ${ago(cash.openedAgo)} · fond de caisse ${fcfa(cash.float)}`}>
            <KV items={[["Espèces encaissées", fcfa(byM("Espèces"))], ["Wave", fcfa(byM("Wave"))], ["Orange Money", fcfa(byM("Orange Money"))], ["Carte bancaire", fcfa(byM("Carte bancaire"))], ["Espèces attendues dans le tiroir", <b key="e">{fcfa(expected)}</b>]]} />
            <h4 className="mb-2 mt-5 font-bold">Billetage (comptage du tiroir)</h4>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">{DENOMS.map((d) => <Field key={d} label={`${d.toLocaleString("fr-FR")} F`}><Input type="number" min={0} value={count[d] ?? ""} onChange={(e) => setCount({ ...count, [d]: Number(e.target.value) })} /></Field>)}</div>
            <div className="mt-3 flex flex-wrap items-center gap-3 text-sm"><span>Compté : <b>{fcfa(counted)}</b></span><span className={cx("rounded-lg px-2.5 py-1 font-bold", counted - expected === 0 ? "bg-ok-soft text-ok" : "bg-danger-soft text-danger")}>Écart : {counted - expected > 0 ? "+" : ""}{fcfa(counted - expected)}</span><Btn sm v="ghost" onClick={() => { let r = expected; const c: Record<number, number> = {}; for (const d of DENOMS) { c[d] = Math.floor(r / d); r -= c[d] * d; } setCount(c); }}>Remplir (démo)</Btn></div>
            <Btn className="mt-4" disabled={!counted} onClick={() => { const c = closeCash(counted); toast(c.counted === c.expected ? "Caisse clôturée sans écart. Bordereau de versement à la banque généré." : `Caisse clôturée avec un écart de ${fcfa(c.counted - c.expected)} : justification demandée au caissier`, c.counted === c.expected ? "ok" : "warn"); setCount({}); }}>Clôturer la caisse</Btn>
          </Panel> : <Panel title="Ouvrir une session de caisse">
            <div className="grid gap-3 sm:grid-cols-2"><Field label="Caissier"><Select value={cashier} onChange={(e) => setCashier(e.target.value)}><option>Ndèye SECK</option><option>Fatou BA</option><option>Ibou NDOYE</option></Select></Field><Field label="Fond de caisse"><Input type="number" value={newFloat} onChange={(e) => setNewFloat(Number(e.target.value))} /></Field></div>
            <Btn className="mt-4" onClick={() => { openCash(cashier, newFloat); toast(`Caisse ouverte par ${cashier}`); }}>Ouvrir la caisse</Btn>
          </Panel>}
          <Panel title="Dernières clôtures" pad={false}><Table dense rows={closings} cols={[{ key: "date", label: "Date" }, { key: "cashier", label: "Caissier" }, { key: "expected", label: "Attendu", render: (c) => fcfa(c.expected), align: "right" }, { key: "counted", label: "Compté", render: (c) => fcfa(c.counted), align: "right" }, { key: "ecart", label: "Écart", render: (c) => <Badge tone={c.counted === c.expected ? "ok" : "danger"}>{c.counted - c.expected > 0 ? "+" : ""}{fcfa(c.counted - c.expected)}</Badge> }, { key: "mobile", label: "Mobile et carte", render: (c) => fcfa(c.mobile), align: "right" }]} /></Panel>
        </div>}
        {tab === "journal" && <Panel pad={false}><Table rows={payments} pageSize={15} onRow={(x) => setReceipt(x)} search={(x) => `${x.receipt} ${x.cashier}`} filters={[{ label: "Moyen", options: ["Espèces", "Wave", "Orange Money", "Carte bancaire", "Caution"], get: (x) => x.method }, { label: "Caissier", options: ["Fatou BA", "Ndèye SECK", "Ibou NDOYE"], get: (x) => x.cashier }]}
          cols={[{ key: "receipt", label: "Reçu", render: (x) => <span className="font-mono text-xs">{x.receipt}</span> }, { key: "date", label: "Date", render: (x) => dateOf(x.ago), value: (x) => -x.ago }, { key: "inv", label: "Facture", render: (x) => invoices.find((i) => i.id === x.invoiceId)?.number }, { key: "p", label: "Patient", render: (x) => { const i = invoices.find((y) => y.id === x.invoiceId); const pp = i ? patient(i.patientId) : undefined; return pp ? fullName(pp) : ""; } }, { key: "method", label: "Moyen", render: (x) => <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: MCOL[x.method] }} />{x.method}</span> }, { key: "cashier", label: "Caissier" }, { key: "amount", label: "Montant", render: (x) => <b>{fcfa(x.amount)}</b>, align: "right", value: (x) => x.amount }]} /></Panel>}
        {tab === "remboursements" && <Panel pad={false}><Table rows={credits} cols={[{ key: "number", label: "Avoir", render: (c) => <b>AV-{c.number}</b> }, { key: "reason", label: "Motif" }, { key: "amount", label: "Montant", render: (c) => fcfa(c.amount), align: "right" }, { key: "status", label: "Statut", render: (c) => <span className="flex items-center gap-2"><Status s={c.status} />{c.method && <span className="text-xs text-muted">{c.method}</span>}</span> }, { key: "a", label: "", render: (c) => c.status === "À rembourser" ? <span className="flex gap-1">{["Espèces", "Wave", "Imputation"].map((m) => <Btn key={m} sm v="soft" onClick={(e) => { e.stopPropagation(); refundCredit(c.id, m); toast(m === "Imputation" ? "Avoir imputé sur la prochaine facture du patient" : `Remboursement de ${fcfa(c.amount)} en ${m}`); }}>{m}</Btn>)}</span> : null }]} /></Panel>}
      </div>

      <Modal open={!!s} onClose={() => setSel(null)} title={s ? `Encaisser la facture ${s.number}` : ""} footer={receipt ? <><Btn v="secondary" onClick={printDoc}>🖨 Imprimer le reçu</Btn><Btn onClick={() => setSel(null)}>Terminer</Btn></> : step === 0 ? <Btn disabled={amount <= 0 || (s ? amount > rest(s) : true) || (method === "Espèces" && given > 0 && given < amount)} onClick={go}>Encaisser {fcfa(amount)}</Btn> : step === 2 ? <Btn onClick={confirm}>Confirmer la réception</Btn> : undefined}>
        {s && p && (receipt ? <ReceiptDoc pay={receipt} /> : <>
          <PatientBanner p={p} compact link={false} />
          <div className="mt-4 grid grid-cols-3 gap-2 text-center text-sm"><div className="rounded-lg bg-bg p-2"><div className="text-xs text-muted">Part patient</div><b>{fcfa(s.due)}</b></div><div className="rounded-lg bg-bg p-2"><div className="text-xs text-muted">Déjà payé</div><b>{fcfa(s.paid)}</b></div><div className="rounded-lg bg-primary-soft p-2"><div className="text-xs text-muted">Reste</div><b className="text-primary">{fcfa(rest(s))}</b></div></div>
          {step === 0 && <>
            <div className="mt-4 grid grid-cols-2 gap-2">{METHODS.map((m) => <button key={m} onClick={() => setMethod(m)} className={cx("rounded-xl border-2 px-3 py-3 text-sm font-semibold", method === m ? "border-primary bg-primary-soft" : "border-line")}><span className="mr-1.5 inline-block h-2.5 w-2.5 rounded-full" style={{ background: MCOL[m] }} />{m}</button>)}</div>
            <div className="mt-4 grid grid-cols-2 gap-3"><Field label="Montant encaissé" hint="Paiement partiel possible"><Input type="number" value={amount} max={rest(s)} onChange={(e) => setAmount(Number(e.target.value))} /></Field>
              {method === "Espèces" && <Field label="Somme remise par le patient"><Input type="number" value={given || ""} onChange={(e) => setGiven(Number(e.target.value))} placeholder={String(amount)} /></Field>}</div>
            {method === "Espèces" && given > amount && <div className="mt-2 rounded-lg bg-info-soft px-3 py-2 text-sm text-info">Monnaie à rendre : <b>{fcfa(given - amount)}</b></div>}
          </>}
          {step === 1 && <div className="mt-6 text-center text-sm"><div className="mx-auto mb-3 h-10 w-10 animate-spin rounded-full border-4 border-primary border-t-transparent" />Demande de paiement {method} envoyée au {p.phone}. Le patient valide sur son téléphone…</div>}
          {step === 2 && <div className="mt-6 rounded-xl border border-ok/30 bg-ok-soft p-4 text-center text-sm"><div className="text-3xl">✓</div><b className="text-ok">Paiement {method} reçu</b><br />Référence {method === "Wave" ? "WV" : "OM"}-{s.number}-8841 · {fcfa(amount)}</div>}
          {!online && <p className="mt-3 text-xs text-warn">Mode hors ligne : espèces et carte restent possibles, le paiement mobile sera confirmé au retour du réseau.</p>}
        </>)}
      </Modal>
      <Modal open={depOpen} onClose={() => setDepOpen(false)} title="Encaisser une caution" footer={<Btn disabled={!depP} onClick={() => { addDeposit(depP!, 50000, "Wave"); toast("Caution de 50 000 FCFA encaissée par Wave"); setDepOpen(false); setDepP(null); }}>Encaisser 50 000 FCFA par Wave</Btn>}>
        <Field label="Patient">{depP ? <PatientBanner p={patient(depP)!} compact link={false} /> : <PatientPicker onPick={(x) => setDepP(x.id)} />}</Field>
        <p className="mt-3 text-xs text-muted">La caution est imputée automatiquement sur la facture de sortie ; le surplus est restitué.</p>
      </Modal>
    </>
  );
}

/* ================================================================ Tiers payant */
export function TiersPayant() {
  const { claims, patient, claimSend, claimFix, claimAccept, toast, batches, sendBatch, remits, matchRemit, invoices } = useDemo();
  const [tab, setTab] = useState("demandes");
  const [sel, setSel] = useState<string | null>(null);
  const [remit, setRemit] = useState<string | null>(null);
  const [conv, setConv] = useState<string | null>(null);
  const c = claims.find((x) => x.id === sel);
  const sum = (st: string) => claims.filter((x) => x.status === st).reduce((a, x) => a + x.amount, 0);
  const toSend = Array.from(new Set(claims.filter((x) => x.status === "À envoyer").map((x) => x.payer))).map((payer) => { const cs = claims.filter((x) => x.status === "À envoyer" && x.payer === payer); return { id: payer, payer, n: cs.length, amount: cs.reduce((a, x) => a + x.amount, 0) }; });
  const open = claims.filter((x) => x.status !== "Payée");
  const groups = ["SEN-CSU (mutuelles)", "IPM", "Assurances privées"];
  const bucket = (m: number) => (m <= 30 * 1440 ? 0 : m <= 60 * 1440 ? 1 : m <= 90 * 1440 ? 2 : 3);
  const aging = groups.map((g) => { const b = [0, 0, 0, 0]; for (const x of open.filter((y) => payerGroup(y.payer) === g)) b[bucket(x.ago)] += x.amount; return { id: g, g, b, total: b.reduce((a, v) => a + v, 0) }; });
  const rm = remits.find((x) => x.id === remit);
  const cv = CONVENTIONS.find((x) => x.payer === conv);
  return (
    <>
      <ModuleHead id="tiers-payant" />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-5">
        <Kpi label="À envoyer" value={fcfa(sum("À envoyer"))} />
        <Kpi label="Envoyées, en attente" value={fcfa(sum("Envoyée") + sum("Acceptée"))} />
        <Kpi label="Rejetées" value={fcfa(sum("Rejetée"))} tone="danger" hint={`${claims.filter((x) => x.status === "Rejetée").length} demande(s) à corriger`} />
        <Kpi label="Encaissées" value={fcfa(sum("Payée"))} tone="ok" />
        <Kpi label="Délai moyen de paiement" value="38 jours" delta="−51 jours" tone="ok" />
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "demandes", label: "Demandes", count: claims.length }, { id: "bordereaux", label: "Bordereaux", count: toSend.length }, { id: "rapprochement", label: "Rapprochement des virements", count: remits.filter((x) => x.status === "À rapprocher").length }, { id: "balance", label: "Balance âgée" }, { id: "conventions", label: "Conventions", count: CONVENTIONS.length }]} />
      <div className="mt-5">
        {tab === "demandes" && <div className="grid gap-6 xl:grid-cols-[1fr_320px]">
          <Panel pad={false}><Table rows={claims} onRow={(x) => setSel(x.id)} pageSize={12} search={(x) => { const y = patient(x.patientId); return `${x.id} ${y?.firstName} ${y?.lastName} ${x.payer}`; }} filters={[{ label: "Statut", options: ["À envoyer", "Envoyée", "Acceptée", "Rejetée", "Payée"], get: (x) => x.status }, { label: "Organisme", options: groups, get: (x) => payerGroup(x.payer) }]}
            cols={[{ key: "id", label: "N°", render: (x) => <span className="font-mono text-xs">{x.id}</span> }, { key: "date", label: "Soins du", render: (x) => dateOf(x.ago), value: (x) => -x.ago }, { key: "p", label: "Patient", render: (x) => { const y = patient(x.patientId); return y ? fullName(y) : ""; } }, { key: "payer", label: "Organisme" }, { key: "amount", label: "Montant", render: (x) => fcfa(x.amount), align: "right", value: (x) => x.amount }, { key: "status", label: "Statut", render: (x) => <span className="flex flex-col"><Status s={x.status} />{x.reason && <span className="mt-0.5 text-xs text-danger">{x.reason}</span>}</span> }]} /></Panel>
          <Panel title="Motifs de rejet (90 jours)"><HBars items={Object.entries(claims.filter((x) => x.reason).reduce<Record<string, number>>((a, x) => { a[x.reason!] = (a[x.reason!] ?? 0) + 1; return a; }, {})).map(([label, value]) => ({ label, value, tone: "danger" as const }))} /><p className="mt-3 text-xs text-muted">Les contrôles avant envoi (droits, plafond, ordonnance jointe) évitent la plupart de ces rejets.</p></Panel>
        </div>}
        {tab === "bordereaux" && <div className="grid gap-6 xl:grid-cols-2">
          <Panel title="Demandes prêtes à envoyer, par organisme" pad={false}><Table rows={toSend} empty="Tout a été envoyé." cols={[{ key: "payer", label: "Organisme", render: (x) => <b>{x.payer}</b> }, { key: "n", label: "Demandes", align: "right" }, { key: "amount", label: "Montant", render: (x) => fcfa(x.amount), align: "right" }, { key: "a", label: "", render: (x) => <Btn sm onClick={(e) => { e.stopPropagation(); const b = sendBatch(x.payer); if (b) toast(`Bordereau ${b.id} généré et transmis électroniquement à ${x.payer}`); }}>Générer et envoyer</Btn> }]} /></Panel>
          <Panel title="Bordereaux transmis" pad={false}><Table rows={batches} cols={[{ key: "id", label: "N°", render: (b) => <b>{b.id}</b> }, { key: "date", label: "Date", render: (b) => dateOf(b.ago) }, { key: "payer", label: "Organisme" }, { key: "n", label: "Demandes", render: (b) => b.claimIds.length || "—", align: "right" }, { key: "amount", label: "Montant", render: (b) => fcfa(b.amount), align: "right" }, { key: "status", label: "Statut", render: (b) => <Status s={b.status} /> }]} /></Panel>
        </div>}
        {tab === "rapprochement" && <div className="grid gap-6 xl:grid-cols-[1fr_1fr]">
          <Panel title="Virements reçus des organismes" sub="Relevé bancaire importé chaque matin" pad={false}><Table rows={remits} onRow={(x) => setRemit(x.id)} empty="Aucun virement à rapprocher." cols={[{ key: "ref", label: "Référence", render: (x) => <span className="font-mono text-xs">{x.ref}</span> }, { key: "date", label: "Reçu le", render: (x) => dateOf(x.ago) }, { key: "payer", label: "Organisme" }, { key: "amount", label: "Montant", render: (x) => <b>{fcfa(x.amount)}</b>, align: "right" }, { key: "status", label: "Statut", render: (x) => <Status s={x.status} /> }]} /></Panel>
          <Panel title={rm ? `Rapprochement — ${rm.ref}` : "Sélectionnez un virement"}>
            {rm ? <>
              <p className="text-sm text-muted">Le système propose les demandes acceptées de <b className="text-ink">{rm.payer}</b> dont la somme correspond au virement.</p>
              <ul className="mt-3 divide-y divide-line rounded-xl border border-line text-sm">{rm.claimIds.map((id) => { const x = claims.find((y) => y.id === id)!; const inv = invoices.find((i) => i.id === x.invoiceId); const y = patient(x.patientId); return <li key={id} className="flex justify-between px-3 py-2"><span>{x.id} · facture {inv?.number} · {y ? fullName(y) : ""}</span><span className="flex items-center gap-2"><b>{fcfa(x.amount)}</b><Status s={x.status} /></span></li>; })}</ul>
              <div className="mt-3 flex items-center justify-between rounded-lg bg-ok-soft px-3 py-2 text-sm text-ok"><span>Virement {fcfa(rm.amount)} = demandes {fcfa(rm.claimIds.reduce((a, id) => a + (claims.find((y) => y.id === id)?.amount ?? 0), 0))}</span><b>✓ équilibré</b></div>
              {rm.status === "À rapprocher" ? <Btn className="mt-4" onClick={() => { matchRemit(rm.id); toast(`Virement rapproché : ${rm.claimIds.length} demande(s) soldée(s), écriture de banque passée`); }}>Valider le rapprochement (lettrage)</Btn> : <p className="mt-4 text-sm font-semibold text-ok">✓ Rapprochement validé</p>}
            </> : <p className="text-sm text-muted">Cliquez sur un virement à gauche.</p>}
          </Panel>
        </div>}
        {tab === "balance" && <Panel title="Balance âgée des créances sur organismes" sub="Montants non encaissés, par ancienneté depuis la date des soins" pad={false}>
          <Table rows={aging} cols={[{ key: "g", label: "Organisme", render: (x) => <b>{x.g}</b> }, ...["0 à 30 jours", "31 à 60 jours", "61 à 90 jours", "plus de 90 jours"].map((l, k) => ({ key: `b${k}`, label: l, render: (x: typeof aging[number]) => <span className={cx(k === 3 && x.b[3] > 0 && "font-bold text-danger")}>{fcfa(x.b[k])}</span>, align: "right" as const })), { key: "total", label: "Total", render: (x) => <b>{fcfa(x.total)}</b>, align: "right" }]} />
          <div className="border-t border-line p-5"><HBars items={aging.map((x) => ({ label: x.g, value: Math.round(x.total / 1000) }))} unit=" k" /><p className="mt-3 text-xs text-muted">Au-delà du délai contractuel (IPM 45 j, CSU 60 j, assurances 30 j), une relance automatique part vers l&apos;organisme.</p></div>
        </Panel>}
        {tab === "conventions" && <Panel pad={false}><Table rows={CONVENTIONS.map((x) => ({ ...x, id: x.payer }))} onRow={(x) => setConv(x.payer)} pageSize={15} filters={[{ label: "Type", options: [...groups, "État (gratuités)"], get: (x) => x.group }]} cols={[{ key: "payer", label: "Organisme", render: (x) => <b>{x.payer}</b> }, { key: "group", label: "Type" }, { key: "rate", label: "Taux", render: (x) => `${x.rate} %`, align: "right" }, { key: "ceiling", label: "Plafond" }, { key: "delay", label: "Délai de paiement", render: (x) => `${x.delay} j`, align: "right" }, { key: "until", label: "Échéance" }]} /></Panel>}
      </div>
      <Drawer open={!!c} onClose={() => setSel(null)} title={c ? `Demande ${c.id}` : ""}>
        {c && <>
          {patient(c.patientId) && <PatientBanner p={patient(c.patientId)!} compact />}
          <div className="my-4 flex items-center gap-2"><Status s={c.status} /><span className="text-sm">{c.payer} · {fcfa(c.amount)}</span></div>
          <div className="mb-4 flex flex-wrap items-center gap-1 text-xs">{["À envoyer", "Envoyée", "Acceptée", "Payée"].map((st, i, a) => <span key={st} className="flex items-center gap-1"><span className={cx("rounded-full px-2.5 py-1 font-semibold", a.indexOf(c.status) >= i ? "bg-primary text-white" : "bg-bg text-muted")}>{st}</span>{i < 3 && <span className="text-muted">→</span>}</span>)}</div>
          {c.status === "Rejetée" && <div className="rounded-xl border border-danger/30 bg-danger-soft p-4 text-sm"><b className="text-danger">Motif du rejet :</b> {c.reason}<p className="mt-2 text-muted">Correction guidée : le numéro d&apos;adhérent est relu sur la carte, le justificatif est joint.</p><Btn className="mt-3" onClick={() => { claimFix(c.id); toast("Demande corrigée et renvoyée"); setSel(null); }}>Corriger et renvoyer</Btn></div>}
          {c.status === "À envoyer" && <Btn onClick={() => { claimSend(c.id); toast("Demande envoyée"); setSel(null); }}>Envoyer</Btn>}
          {c.status === "Envoyée" && <Btn v="soft" onClick={() => { claimAccept(c.id); toast("Accord de l'organisme reçu"); }}>Simuler l&apos;accord de l&apos;organisme</Btn>}
          <div className="mt-5 text-xs text-muted">Format électronique conforme SEN-CSU (FHIR Claim) · pièces jointes : facture, ordonnance, résultats.</div>
        </>}
      </Drawer>
      <Drawer open={!!cv} onClose={() => setConv(null)} title={cv?.payer ?? ""}>
        {cv && <KV items={[["Type", cv.group], ["Taux de prise en charge", `${cv.rate} %`], ["Plafond", cv.ceiling], ["Délai de paiement contractuel", `${cv.delay} jours`], ["Exclusions", cv.excluded], ["Canal de transmission", cv.channel], ["Interlocuteur", cv.contact], ["Fin de la convention", cv.until], ["Grille tarifaire", GRID_LABEL[gridOf(cv.payer)]]]} />}
      </Drawer>
    </>
  );
}

/* ================================================================ Gratuités */
function GratuitesMain() {
  const { invoices, patient } = useDemo();
  const free = invoices.filter((i) => i.payer.startsWith("État"));
  const plans = [
    { label: "Gratuité des soins des enfants de moins de 5 ans", value: 18.4, n: 2214 },
    { label: "Plan Sésame (60 ans et plus)", value: 11.2, n: 1306 },
    { label: "Césarienne gratuite", value: 9.7, n: 214 },
    { label: "Dialyse (insuffisance rénale chronique)", value: 14.1, n: 96 },
    { label: "Prise en charge des indigents (bourses de sécurité familiale)", value: 6.3, n: 512 },
  ];
  return (
    <>
      
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi label="Montant à rembourser par l'État" value={`${plans.reduce((a, p) => a + p.value, 0).toFixed(1).replace(".", ",")} M FCFA`} hint="ce trimestre" />
        <Kpi label="Bénéficiaires" value={plans.reduce((a, p) => a + p.n, 0).toLocaleString("fr-FR")} />
        <Kpi label="Dossiers justifiés à 100 %" value="97 %" tone="ok" />
        <Kpi label="Arriérés de l'État" value="42 M FCFA" tone="warn" hint="suivis par politique" />
      </div>
      <div className="grid gap-6 xl:grid-cols-2">
        <Panel title="Coût par politique de gratuité (M FCFA)" actions={<Link href="/demo/plan-sesame" className="text-sm font-semibold text-primary">Module Plan Sésame →</Link>}><HBars items={plans.map((p) => ({ label: p.label, value: p.value }))} unit=" M" /></Panel>
        <Panel title="État récapitulatif pour l'Agence de la CSU" pad={false}>
          <Table rows={plans.map((p, i) => ({ ...p, id: String(i) }))} cols={[{ key: "label", label: "Politique" }, { key: "n", label: "Bénéficiaires", align: "right" }, { key: "value", label: "Montant", render: (p) => `${String(p.value).replace(".", ",")} M`, align: "right" }, { key: "s", label: "État", render: () => <Badge tone="ok">prêt à transmettre</Badge> }]} />
        </Panel>
        <Panel title="Dernières prestations gratuites (justificatifs)" pad={false} className="xl:col-span-2">
          <Table rows={free} pageSize={8} cols={[{ key: "number", label: "Facture", render: (i) => <b>{i.number}</b> }, { key: "date", label: "Date", render: (i) => dateOf(i.ago) }, { key: "p", label: "Bénéficiaire", render: (i) => { const x = patient(i.patientId); return x ? `${fullName(x)} (${x.age} ans)` : ""; } }, { key: "payer", label: "Politique" }, { key: "lines", label: "Prestations", render: (i) => i.lines.map((l) => l.label).join(", ") }, { key: "total", label: "Montant", render: (i) => fcfa(i.total), align: "right" }]} />
        </Panel>
        <Panel title="Évolution mensuelle des actes gratuits (milliers)" className="xl:col-span-2"><Bars values={SERIES.consultations.map((v) => Math.round(v * 0.31) / 10)} labels={MONTHS} highlightLast /></Panel>
      </div>
    </>
  );
}
export const _f = [Progress, Textarea];

export function Gratuites() {
  const [tab, setTab] = useState("main");
  return (
    <>
      <ModuleHead id="gratuites" />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "main", label: "Synthèse" }, { id: "justif", label: "Justificatifs" }, { id: "arr", label: "Arriérés de l'État" }]} />
      <div className="mt-5">{tab === "justif" ? <Justificatifs /> : tab === "arr" ? <Arrieres /> : <GratuitesMain />}</div>
    </>
  );
}
