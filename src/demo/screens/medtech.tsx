"use client";
import { Pharmacovigilance, Preparations, VenteExterne } from "./deep7";
import { BlocConso, BlocProgramme, BlocSSPI, LabAuto, LabQC, MatCPN, MatNN } from "./deep6";
import Link from "next/link";
import { useState } from "react";
import { DRUGS, LAB_TESTS, fullName } from "../data";
import { ModuleHead } from "../shell";
import { ago, fcfa, useDemo, type LabOrder, type Labour } from "../store";
import { Badge, Btn, Drawer, Field, Input, Kpi, Modal, Panel, Progress, Status, Table, Tabs, cx } from "../ui";
import { PatientBanner } from "./common";
import { ResultTable } from "./clinical";

/* ================================================================ Bloc opératoire */
const CHECK = ["Avant l'anesthésie : identité, site opératoire, consentement, allergies", "Avant l'incision : équipe présentée, antibioprophylaxie, imagerie affichée", "Avant la sortie de salle : compte des compresses et instruments, prélèvements étiquetés"];
function BlocMain() {
  const { surgeries, patient, surgeryCheck, surgeryStatus, toast } = useDemo();
  const [sel, setSel] = useState<string | null>(null);
  const rooms = Array.from(new Set(surgeries.map((s) => s.room))).sort();
  const s = surgeries.find((x) => x.id === sel);
  const p = s ? patient(s.patientId) : undefined;
  const H0 = 8, H1 = 18;
  return (
    <>
      
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi label="Interventions du jour" value={surgeries.length} />
        <Kpi label="Taux d'occupation des salles" value="82 %" tone="ok" />
        <Kpi label="Check-list OMS complète" value={`${Math.round((surgeries.filter((x) => x.checklist.every(Boolean)).length / surgeries.length) * 100)} %`} hint="objectif 100 %" tone="warn" />
        <Kpi label="Retard moyen au premier patient" value="14 min" delta="−11 min en 3 mois" tone="ok" />
      </div>
      <Panel title="Planning des salles" sub="Cliquez sur une intervention" pad={false}>
        <div className="overflow-x-auto p-4">
          <div className="min-w-[760px]">
            <div className="ml-28 grid text-[11px] text-muted" style={{ gridTemplateColumns: `repeat(${H1 - H0}, 1fr)` }}>{Array.from({ length: H1 - H0 }, (_, i) => <span key={i}>{H0 + i} h</span>)}</div>
            {rooms.map((r) => (
              <div key={r} className="mt-2 flex items-center">
                <span className="w-28 text-sm font-semibold">{r}</span>
                <div className="relative h-14 flex-1 rounded-lg bg-bg">
                  {surgeries.filter((x) => x.room === r).map((x) => { const px = patient(x.patientId); const left = ((x.start - H0) / (H1 - H0)) * 100; const w = (x.duration / (H1 - H0)) * 100; return (
                    <button key={x.id} onClick={() => setSel(x.id)} style={{ left: `${left}%`, width: `${w}%` }} className={cx("absolute top-1 bottom-1 overflow-hidden rounded-md px-2 text-left text-[11px] text-white shadow", x.status === "Terminée" ? "bg-muted" : x.status === "En cours" ? "bg-danger" : "bg-primary")}>
                      <b className="block truncate">{x.procedure}</b><span className="block truncate opacity-90">{px ? fullName(px) : ""}</span>
                    </button>); })}
                </div>
              </div>
            ))}
          </div>
        </div>
      </Panel>
      <Drawer open={!!s} onClose={() => setSel(null)} title={s?.procedure ?? ""}>
        {s && p && <>
          <PatientBanner p={p} compact />
          <div className="my-4 flex flex-wrap gap-2 text-sm"><Badge>{s.room}</Badge><Badge>{String(Math.floor(s.start)).padStart(2, "0")}:{s.start % 1 ? "30" : "00"} · {String(s.duration).replace(".", ",")} h</Badge><Badge>{s.surgeon}</Badge><Status s={s.status} /></div>
          <h4 className="mb-2 font-bold">Check-list « Sécurité du patient au bloc » (OMS)</h4>
          <ul className="flex flex-col gap-2">{CHECK.map((c, i) => <li key={i}><label className={cx("flex cursor-pointer gap-3 rounded-xl border p-3 text-sm", s.checklist[i] ? "border-ok/40 bg-ok-soft" : "border-line")}><input type="checkbox" checked={s.checklist[i]} onChange={() => surgeryCheck(s.id, i)} className="mt-0.5 h-4 w-4 accent-[var(--color-primary)]" />{c}</label></li>)}</ul>
          <div className="mt-5 flex gap-2">
            {s.status === "Programmée" && <Btn disabled={!s.checklist[0]} onClick={() => { surgeryStatus(s.id, "En cours"); toast("Intervention démarrée"); }}>Démarrer l&apos;intervention</Btn>}
            {s.status === "En cours" && <Btn disabled={!s.checklist.every(Boolean)} onClick={() => { surgeryStatus(s.id, "Terminée"); toast("Intervention terminée : compte rendu opératoire et consommables facturés"); }}>Terminer</Btn>}
          </div>
          {!s.checklist[0] && s.status === "Programmée" && <p className="mt-2 text-xs text-danger">L&apos;intervention ne peut pas démarrer tant que le premier temps n&apos;est pas validé.</p>}
        </>}
      </Drawer>
    </>
  );
}

/* ================================================================ Maternité — partogramme */
function Partogramme({ t }: { t: Labour }) {
  const W = 520, H = 220, hours = 12;
  const x = (i: number) => 40 + (i / hours) * (W - 60);
  const y = (d: number) => H - 30 - ((d - 0) / 10) * (H - 50);
  const start = t.dilation[0] ?? 4;
  const pts = t.dilation.map((d, i) => `${x(i)},${y(d)}`).join(" ");
  const alertX = x(10 - start);
  const late = t.dilation.some((d, i) => d < start + i - 0.01);
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full">
        {[0, 2, 4, 6, 8, 10].map((d) => <g key={d}><line x1={40} x2={W - 20} y1={y(d)} y2={y(d)} stroke="var(--color-line)" /><text x={30} y={y(d) + 4} fontSize="10" textAnchor="end" fill="var(--color-muted)">{d}</text></g>)}
        {Array.from({ length: hours + 1 }, (_, i) => <text key={i} x={x(i)} y={H - 12} fontSize="10" textAnchor="middle" fill="var(--color-muted)">{i}h</text>)}
        <line x1={x(0)} y1={y(start)} x2={alertX} y2={y(10)} stroke="#c9822b" strokeWidth="2" strokeDasharray="5 4" />
        <line x1={x(4)} y1={y(start)} x2={alertX + (x(4) - x(0))} y2={y(10)} stroke="#c0392b" strokeWidth="2" strokeDasharray="5 4" />
        <polyline points={pts} fill="none" stroke="var(--color-primary)" strokeWidth="3" />
        {t.dilation.map((d, i) => <circle key={i} cx={x(i)} cy={y(d)} r="4.5" fill="var(--color-primary)" />)}
        <text x={alertX - 4} y={y(10) - 4} fontSize="10" fill="#c9822b" textAnchor="end">ligne d&apos;alerte</text>
        <text x={alertX + (x(4) - x(0)) + 4} y={y(10) - 4} fontSize="10" fill="#c0392b">ligne d&apos;action</text>
      </svg>
      <div className="text-xs text-muted">Dilatation du col (cm) en fonction des heures de travail</div>
      {late && <div className="mt-2 rounded-lg bg-danger-soft px-3 py-2 text-sm font-semibold text-danger">⚠ La courbe passe à droite de la ligne d&apos;alerte : appeler le gynécologue, envisager une référence ou une césarienne.</div>}
    </div>
  );
}
function MaterniteMain() {
  const { labour, patient, partoAdd, partoDeliver, toast } = useDemo();
  const [sel, setSel] = useState(labour[1]?.id ?? labour[0]?.id);
  const [d, setD] = useState("7");
  const [f, setF] = useState("138");
  const t = labour.find((x) => x.id === sel)!;
  const p = patient(t.patientId);
  return (
    <>
      
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi label="Femmes en travail" value={labour.filter((x) => x.status === "Travail").length} />
        <Kpi label="Accouchements ce mois" value="312" />
        <Kpi label="Taux de césarienne" value="19 %" hint="recommandation OMS 10–15 %" tone="warn" />
        <Kpi label="Consultations prénatales CPN4" value="71 %" delta="+6 points" tone="ok" />
      </div>
      <div className="grid gap-6 xl:grid-cols-[300px_1fr]">
        <Panel title="Salle de naissance" pad={false}>
          <ul className="divide-y divide-line">{labour.map((x) => { const px = patient(x.patientId); const late = x.dilation.some((dd, i) => dd < (x.dilation[0] ?? 4) + i - 0.01); return px && <li key={x.id}><button onClick={() => setSel(x.id)} className={cx("w-full px-4 py-3 text-left text-sm", sel === x.id && "bg-primary-soft")}><div className="flex justify-between"><b>{fullName(px)}</b>{late && x.status === "Travail" && <span className="text-danger">⚠</span>}</div><div className="text-xs text-muted">{x.weeks} SA · {x.parity} · depuis {x.admitted} h</div><div className="mt-1"><Status s={x.status} /></div></button></li>; })}</ul>
        </Panel>
        <div className="flex flex-col gap-5">
          {p && <PatientBanner p={p} compact />}
          <Panel title="Partogramme numérique (OMS)" sub={`${t.weeks} semaines d'aménorrhée · ${t.parity}`}>
            <Partogramme t={t} />
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              <div><div className="mb-1 text-xs font-semibold uppercase text-muted">Rythme cardiaque fœtal</div><div className="flex items-end gap-1">{t.fhr.map((v, i) => <div key={i} title={`${v} bpm`} className={cx("w-5 rounded-t", v < 110 || v > 160 ? "bg-danger" : "bg-info")} style={{ height: (v - 90) * 1.1 }} />)}</div><div className="text-xs text-muted">normal : 110 à 160 battements par minute</div></div>
              {t.status === "Travail" ? <div className="flex flex-col gap-2">
                <div className="grid grid-cols-2 gap-2"><Field label="Dilatation (cm)"><Input type="number" min={0} max={10} value={d} onChange={(e) => setD(e.target.value)} /></Field><Field label="RCF (bpm)"><Input type="number" value={f} onChange={(e) => setF(e.target.value)} /></Field></div>
                <Btn v="soft" onClick={() => { partoAdd(t.id, Number(d), Number(f)); toast("Mesure ajoutée au partogramme"); }}>Ajouter la mesure de l&apos;heure</Btn>
                <div className="flex gap-2"><Btn onClick={() => { partoDeliver(t.id, "Fille, 3,10 kg, Apgar 9/10", false); toast("Naissance enregistrée : déclaration à l'état civil préparée, DHIS2 informé"); }}>Accouchement</Btn><Btn v="secondary" onClick={() => { partoDeliver(t.id, "Garçon, 3,45 kg, Apgar 8/10", true); toast("Césarienne enregistrée"); }}>Césarienne</Btn></div>
              </div> : <div className="rounded-xl border border-ok/30 bg-ok-soft p-4 text-sm"><b className="text-ok">✓ {t.status}</b><br />{t.baby}<br /><span className="text-xs text-muted">Certificat de naissance prêt pour l&apos;état civil · vaccination BCG et polio programmée</span></div>}
            </div>
          </Panel>
        </div>
      </div>
    </>
  );
}

/* ================================================================ Laboratoire */
function LaboratoireMain() {
  const { labs, patient, labAdvance, labValidate, toast } = useDemo();
  const [tab, setTab] = useState("travail");
  const [sel, setSel] = useState<LabOrder | null>(null);
  const [vals, setVals] = useState<Record<string, Record<string, string>>>({});
  const s = sel ? labs.find((l) => l.id === sel.id) : undefined;
  const list = labs.filter((l) => (tab === "travail" ? l.status !== "Validé" : tab === "valides" ? l.status === "Validé" : !!l.critical));
  const p = s ? patient(s.patientId) : undefined;
  const fill = () => { if (!s) return; const v: Record<string, Record<string, string>> = {}; for (const c of s.tests) { const t = LAB_TESTS.find((x) => x.code === c)!; v[c] = {}; for (const pp of t.params) v[c][pp.name] = String(pp.min !== undefined && pp.max !== undefined ? +((pp.min + pp.max) / 2).toFixed(1) : pp.max ?? 0); } if (s.tests.includes("K")) v.K.Potassium = "6.8"; setVals(v); };
  return (
    <>
      
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi label="Demandes en cours" value={labs.filter((l) => l.status !== "Validé").length} />
        <Kpi label="Urgences" value={labs.filter((l) => l.urgent && l.status !== "Validé").length} tone="danger" />
        <Kpi label="Délai moyen de rendu" value="2 h 10" delta="−35 min" tone="ok" />
        <Kpi label="Valeurs critiques non lues" value={labs.filter((l) => l.critical).length} tone="danger" />
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "travail", label: "Liste de travail", count: labs.filter((l) => l.status !== "Validé").length }, { id: "valides", label: "Validés" }, { id: "critiques", label: "Valeurs critiques", count: labs.filter((l) => l.critical).length }]} />
      <Panel pad={false} className="mt-4">
        <Table rows={list} onRow={(l) => { setSel(l); setVals({}); }} search={(l) => { const x = patient(l.patientId); return `${l.id} ${x?.firstName} ${x?.lastName}`; }}
          cols={[
            { key: "id", label: "N° demande", render: (l) => <span className="font-mono text-xs">{l.id}</span> },
            { key: "p", label: "Patient", render: (l) => { const x = patient(l.patientId); return x ? <b>{fullName(x)}</b> : ""; } },
            { key: "tests", label: "Examens", render: (l) => l.tests.map((c) => LAB_TESTS.find((t) => t.code === c)?.name).join(", ") },
            { key: "urgent", label: "Priorité", render: (l) => l.urgent ? <Badge tone="danger">Urgent</Badge> : <Badge>Normal</Badge> },
            { key: "ago", label: "Demandé", render: (l) => ago(l.ago), value: (l) => l.ago },
            { key: "status", label: "Statut", render: (l) => <span className="flex items-center gap-1.5"><Status s={l.status} />{l.critical && <Badge tone="danger">⚠ critique</Badge>}</span> },
          ]} />
      </Panel>
      <Drawer wide open={!!s} onClose={() => setSel(null)} title={s ? `Demande ${s.id}` : ""}>
        {s && p && <>
          <PatientBanner p={p} compact />
          <div className="my-4 flex items-center gap-1 text-xs">{(["Demandé", "Prélevé", "En analyse", "Validé"] as const).map((st, i, a) => <span key={st} className="flex items-center gap-1"><span className={cx("rounded-full px-2.5 py-1 font-semibold", a.indexOf(s.status) >= i ? "bg-primary text-white" : "bg-bg text-muted")}>{st}</span>{i < 3 && <span className="text-muted">→</span>}</span>)}</div>
          {s.status === "Demandé" && <Btn onClick={() => { labAdvance(s.id); toast("Tube étiqueté (code-barres) et prélèvement enregistré"); }}>Enregistrer le prélèvement</Btn>}
          {s.status === "Prélevé" && <Btn onClick={() => { labAdvance(s.id); toast("Échantillon reçu, envoyé sur l'automate"); }}>Réception et passage sur l&apos;automate</Btn>}
          {s.status === "En analyse" && <>
            <div className="mb-3 flex items-center justify-between"><h4 className="font-bold">Saisie des résultats</h4><Btn sm v="soft" onClick={fill}>Recevoir les résultats de l&apos;automate</Btn></div>
            {s.tests.map((c) => { const t = LAB_TESTS.find((x) => x.code === c)!; return <div key={c} className="mb-4"><div className="mb-1 text-sm font-semibold">{t.name} <span className="text-xs font-normal text-muted">LOINC {t.loinc}</span></div><div className="grid gap-2 sm:grid-cols-2">{t.params.map((pp) => { const v = vals[c]?.[pp.name] ?? ""; const n = Number(v); const out = v !== "" && ((pp.max !== undefined && n > pp.max) || (pp.min !== undefined && n < pp.min)); return <Field key={pp.name} label={`${pp.name} (${pp.unit})${pp.min !== undefined ? ` · ${pp.min}–${pp.max}` : ""}`}><Input value={v} className={cx(out && "border-danger font-bold text-danger")} onChange={(e) => setVals({ ...vals, [c]: { ...vals[c], [pp.name]: e.target.value } })} /></Field>; })}</div></div>; })}
            <Btn onClick={() => { const r: LabOrder["results"] = {}; for (const c of s.tests) { r[c] = {}; for (const [k, v] of Object.entries(vals[c] ?? {})) r[c][k] = Number(String(v).replace(",", ".")); } labValidate(s.id, r); toast("Résultats validés par la biologiste : médecin prévenu, DPI national mis à jour"); }}>Valider biologiquement</Btn>
          </>}
          {s.status === "Validé" && <><ResultTable results={s.results} />{s.critical && <div className="mt-3 rounded-lg bg-danger px-3 py-2 text-sm font-semibold text-white">⚠ Valeur critique : {s.critical} — le médecin prescripteur a été appelé et l&apos;appel est tracé.</div>}<p className="mt-3 text-xs text-muted">Validé par Dr Awa Seck, biologiste. Compte rendu disponible dans le dossier et sur le portail patient.</p></>}
        </>}
      </Drawer>
    </>
  );
}

/* ================================================================ Pharmacie */
export function Pharmacie() {
  const { rx, stock, patient, dispense, restock, toast } = useDemo();
  const [tab, setTab] = useState("ordonnances");
  const low = stock.filter((d) => d.stock <= d.min);
  const soon = stock.filter((d) => d.expiry < "2027-03");
  return (
    <>
      <ModuleHead id="pharmacie" />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi label="Ordonnances à dispenser" value={rx.filter((r) => r.status === "À dispenser").length} />
        <Kpi label="Ruptures ou stock bas" value={low.length} tone="danger" />
        <Kpi label="Péremption avant 3 mois" value={soon.length} tone="warn" />
        <Kpi label="Valeur du stock" value={fcfa(stock.reduce((a, d) => a + d.stock * d.price, 0))} />
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "ordonnances", label: "Ordonnances", count: rx.filter((r) => r.status === "À dispenser").length }, { id: "stock", label: "Stock" }, { id: "stupefiants", label: "Registre des stupéfiants" }, { id: "preparations", label: "Préparations" }, { id: "externe", label: "Vente externe" }, { id: "pv", label: "Pharmacovigilance" }]} />
      <div className="mt-4">
        {tab === "ordonnances" && <Panel pad={false}><Table rows={rx} cols={[
          { key: "id", label: "N°", render: (r) => <span className="font-mono text-xs">{r.id}</span> },
          { key: "p", label: "Patient", render: (r) => { const x = patient(r.patientId); return x ? <Link href={`/demo/dossier?p=${x.id}`} className="font-semibold hover:text-primary">{fullName(x)}</Link> : ""; } },
          { key: "lines", label: "Médicaments", render: (r) => r.lines.map((l) => DRUGS.find((d) => d.code === l.drug)?.name.split(" ")[0]).join(", ") },
          { key: "by", label: "Prescripteur" },
          { key: "ago", label: "Reçue", render: (r) => ago(r.ago), value: (r) => r.ago },
          { key: "status", label: "Statut", render: (r) => <Status s={r.status} /> },
          { key: "a", label: "", render: (r) => r.status === "À dispenser" ? <Btn sm onClick={(e) => { e.stopPropagation(); dispense(r.id); toast("Dispensé : stock décrémenté par lot (premier périmé, premier sorti)"); }}>Dispenser</Btn> : null },
        ]} /></Panel>}
        {tab === "stock" && <Panel pad={false}><Table rows={stock.map((d) => ({ ...d, id: d.code }))} search={(d) => d.name} filters={[{ label: "Alerte", options: ["Stock bas", "Normal"], get: (d) => (d.stock <= d.min ? "Stock bas" : "Normal") }]} cols={[
          { key: "name", label: "Médicament", render: (d) => <b>{d.name}</b> },
          { key: "form", label: "Forme" },
          { key: "lot", label: "Lot" },
          { key: "expiry", label: "Péremption", render: (d) => <span className={cx(d.expiry < "2027-03" && "font-bold text-warn")}>{d.expiry.split("-").reverse().join("/")}</span> },
          { key: "stock", label: "Stock", render: (d) => <div className="w-32"><div className="flex justify-between text-xs"><b className={cx(d.stock <= d.min && "text-danger")}>{d.stock}</b><span className="text-muted">min {d.min}</span></div><Progress value={Math.min(100, (d.stock / (d.min * 3)) * 100)} tone={d.stock <= d.min ? "danger" : "ok"} /></div>, value: (d) => d.stock },
          { key: "a", label: "", render: (d) => d.stock <= d.min ? <Btn sm v="soft" onClick={(e) => { e.stopPropagation(); restock(d.code, d.min * 3); toast(`Commande envoyée à la SEN-PNA et réceptionnée : ${d.name}`); }}>Commander à la PNA</Btn> : null },
        ]} /></Panel>}
        {tab === "preparations" && <Preparations />}
        {tab === "externe" && <VenteExterne />}
        {tab === "pv" && <Pharmacovigilance />}
        {tab === "stupefiants" && <Panel pad={false}><Table dense rows={[{ id: "1", d: "Morphine 10 mg/1 ml", mvt: "Sortie", q: 2, who: "Ousmane Faye, IDE réanimation", pat: "Lit R2", t: "il y a 1 h" }, { id: "2", d: "Morphine 10 mg/1 ml", mvt: "Entrée", q: 50, who: "Dr Sophie Ndiaye, pharmacienne", pat: "Livraison PNA", t: "il y a 2 j" }, { id: "3", d: "Kétamine 50 mg/ml", mvt: "Sortie", q: 1, who: "Dr Ibrahima Kane, anesthésiste", pat: "Bloc 2", t: "il y a 3 h" }, { id: "4", d: "Diazépam 10 mg", mvt: "Sortie", q: 1, who: "Khady Diouf, IDE", pat: "Urgences box 3", t: "il y a 5 h" }]} cols={[{ key: "d", label: "Produit" }, { key: "mvt", label: "Mouvement", render: (r) => <Badge tone={r.mvt === "Entrée" ? "ok" : "info"}>{r.mvt}</Badge> }, { key: "q", label: "Qté", align: "right" }, { key: "pat", label: "Destination" }, { key: "who", label: "Responsable (double signature)" }, { key: "t", label: "Quand" }]} /></Panel>}
      </div>
    </>
  );
}

/* ================================================================ Imagerie */
export function Imagerie() {
  const { patient, toast } = useDemo();
  const [sel, setSel] = useState<string | null>(null);
  const [cr, setCr] = useState("");
  const exams = [
    { id: "IM-2611", p: "p1", type: "Radiographie thoracique", mod: "CR", status: "À interpréter", urgent: true, ago: 35 },
    { id: "IM-2610", p: "p7", type: "Scanner cérébral sans injection", mod: "CT", status: "À interpréter", urgent: true, ago: 50 },
    { id: "IM-2609", p: "p12", type: "Échographie obstétricale", mod: "US", status: "Interprété", urgent: false, ago: 95 },
    { id: "IM-2608", p: "p21", type: "Radiographie du poignet", mod: "CR", status: "Interprété", urgent: false, ago: 130 },
    { id: "IM-2607", p: "p33", type: "IRM du genou", mod: "MR", status: "Programmé", urgent: false, ago: 0 },
    { id: "IM-2606", p: "p40", type: "Mammographie", mod: "MG", status: "Programmé", urgent: false, ago: 0 },
  ];
  const e = exams.find((x) => x.id === sel);
  const p = e ? patient(e.p) : undefined;
  return (
    <>
      <ModuleHead id="imagerie" />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi label="Examens du jour" value="64" />
        <Kpi label="À interpréter" value="2" tone="warn" />
        <Kpi label="Délai de compte rendu" value="3 h 20" delta="−1 h 40 avec la téléradiologie" tone="ok" />
        <Kpi label="Disponibilité du scanner" value="96 %" tone="ok" />
      </div>
      <Panel pad={false}><Table rows={exams} onRow={(x) => { setSel(x.id); setCr(""); }} cols={[{ key: "id", label: "N°" }, { key: "p", label: "Patient", render: (x) => { const y = patient(x.p); return y ? fullName(y) : ""; } }, { key: "type", label: "Examen" }, { key: "mod", label: "Modalité", render: (x) => <Badge tone="info">{x.mod}</Badge> }, { key: "urgent", label: "Priorité", render: (x) => x.urgent ? <Badge tone="danger">Urgent</Badge> : <Badge>Normal</Badge> }, { key: "status", label: "Statut", render: (x) => <Status s={x.status} /> }]} /></Panel>
      <Drawer wide open={!!e} onClose={() => setSel(null)} title={e?.type ?? ""}>
        {e && p && <>
          <PatientBanner p={p} compact />
          <div className="mt-4 grid aspect-[4/3] place-items-center rounded-xl bg-black text-center text-white/70">
            <svg viewBox="0 0 200 150" className="h-4/5"><ellipse cx="100" cy="80" rx="70" ry="60" fill="#333" /><ellipse cx="72" cy="80" rx="26" ry="45" fill="#111" /><ellipse cx="128" cy="80" rx="26" ry="45" fill="#111" /><rect x="96" y="20" width="8" height="120" fill="#555" />{[30, 45, 60, 75, 90, 105].map((y) => <path key={y} d={`M40 ${y} Q100 ${y + 12} 160 ${y}`} stroke="#666" fill="none" strokeWidth="3" />)}</svg>
          </div>
          <div className="mt-2 flex flex-wrap gap-2 text-xs text-muted"><span>Visionneuse DICOM : zoom, contraste, mesures</span><span>· PACS · avis à distance possible</span></div>
          <div className="mt-4"><Field label="Compte rendu"><textarea value={cr} onChange={(x) => setCr(x.target.value)} placeholder="Indication, technique, résultats, conclusion…" className="min-h-28 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm" /></Field></div>
          <div className="mt-3 flex flex-wrap gap-2"><Btn v="soft" onClick={() => setCr("Indication : fièvre et toux.\nRésultat : pas de foyer de condensation. Pas d'épanchement pleural. Index cardio-thoracique normal.\nConclusion : radiographie thoracique normale.")}>Modèle de compte rendu</Btn><Btn disabled={!cr} onClick={() => { toast("Compte rendu signé et envoyé au prescripteur et au DPI national"); setSel(null); }}>Signer</Btn><Btn v="secondary" onClick={() => toast("Demande d'avis envoyée au radiologue de garde du CHU de Fann")}>Demander un avis à distance</Btn></div>
        </>}
      </Drawer>
    </>
  );
}

/* ================================================================ Télémédecine */
export function Telemedecine() {
  const { toast } = useDemo();
  const [call, setCall] = useState(false);
  const req = [
    { id: "1", from: "Centre de santé de Kédougou", spec: "Dermatologie", patient: "Garçon, 9 ans", motif: "Lésions cutanées étendues, photos jointes", status: "En attente", ago: "il y a 25 min" },
    { id: "2", from: "Hôpital régional de Matam", spec: "Cardiologie", patient: "Femme, 62 ans", motif: "ECG anormal, avis sur la conduite à tenir", status: "En attente", ago: "il y a 1 h" },
    { id: "3", from: "Poste de santé de Bakel", spec: "Pédiatrie", patient: "Nourrisson, 4 mois", motif: "Fièvre persistante malgré le traitement", status: "Répondu", ago: "il y a 3 h" },
    { id: "4", from: "Centre de santé de Podor", spec: "Gynécologie", patient: "Femme, 28 ans", motif: "Échographie : placenta bas inséré ?", status: "Répondu", ago: "hier" },
  ];
  return (
    <>
      <ModuleHead id="telemedecine" />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi label="Téléconsultations ce mois" value="186" delta="+42 %" tone="ok" />
        <Kpi label="Demandes d'avis en attente" value="2" tone="warn" />
        <Kpi label="Délai de réponse moyen" value="1 h 50" />
        <Kpi label="Évacuations évitées" value="47" hint="estimation ce trimestre" tone="ok" />
      </div>
      <div className="grid gap-6 xl:grid-cols-[1fr_420px]">
        <Panel title="Demandes d'avis des structures régionales" pad={false}>
          <Table rows={req} cols={[{ key: "from", label: "Demandeur" }, { key: "spec", label: "Spécialité" }, { key: "patient", label: "Patient" }, { key: "motif", label: "Motif" }, { key: "ago", label: "Reçue" }, { key: "status", label: "Statut", render: (r) => <Status s={r.status} /> }, { key: "a", label: "", render: (r) => r.status === "En attente" ? <Btn sm onClick={() => setCall(true)}>Rejoindre</Btn> : null }]} />
        </Panel>
        <div className="overflow-hidden rounded-2xl bg-[#111] text-white shadow-lg">
          <div className="relative grid aspect-video place-items-center bg-gradient-to-br from-[#1f3a33] to-[#0d1b17]">
            {call ? <><div className="text-center"><div className="mx-auto mb-2 grid h-20 w-20 place-items-center rounded-full bg-white/10 text-2xl">IS</div><div className="font-semibold">Dr Ibrahima Sy — Kédougou</div><div className="text-xs text-white/60">connexion faible : vidéo adaptée à 3G</div></div><div className="absolute bottom-3 right-3 h-20 w-28 rounded-lg bg-white/10 text-center text-[10px] leading-[80px]">Vous</div></> : <div className="text-sm text-white/60">Aucun appel en cours</div>}
          </div>
          <div className="flex justify-center gap-3 p-4">{call ? <><Btn v="secondary" onClick={() => toast("Photo haute définition demandée")}>📷 Photo</Btn><Btn v="secondary" onClick={() => toast("Compte rendu d'avis rédigé et envoyé au demandeur")}>Rédiger l&apos;avis</Btn><Btn v="danger" onClick={() => setCall(false)}>Raccrocher</Btn></> : <Btn onClick={() => setCall(true)}>Démarrer une téléconsultation</Btn>}</div>
        </div>
      </div>
    </>
  );
}
export const _m = Modal;

export function Bloc() {
  const [tab, setTab] = useState("main");
  return (
    <>
      <ModuleHead id="bloc" />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "main", label: "Planning et check-list" }, { id: "prog", label: "Programmation" }, { id: "sspi", label: "Salle de réveil" }, { id: "conso", label: "Consommables et implants" }]} />
      <div className="mt-5">{tab === "prog" ? <BlocProgramme /> : tab === "sspi" ? <BlocSSPI /> : tab === "conso" ? <BlocConso /> : <BlocMain />}</div>
    </>
  );
}

export function Maternite() {
  const [tab, setTab] = useState("main");
  return (
    <>
      <ModuleHead id="maternite" />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "main", label: "Salle de naissance" }, { id: "cpn", label: "Suivi prénatal" }, { id: "nn", label: "Nouveau-nés" }]} />
      <div className="mt-5">{tab === "cpn" ? <MatCPN /> : tab === "nn" ? <MatNN /> : <MaterniteMain />}</div>
    </>
  );
}

export function Laboratoire() {
  const [tab, setTab] = useState("main");
  return (
    <>
      <ModuleHead id="laboratoire" />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "main", label: "Demandes et résultats" }, { id: "qc", label: "Contrôle qualité" }, { id: "auto", label: "Automates" }]} />
      <div className="mt-5">{tab === "qc" ? <LabQC /> : tab === "auto" ? <LabAuto /> : <LaboratoireMain />}</div>
    </>
  );
}
