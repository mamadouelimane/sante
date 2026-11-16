"use client";
import { DossierSuivi, DossierVaccins } from "./deep9";
import { AppSoignant } from "./deep10";
import { ConsultStats, DocsMedicaux, MedRisque, Perfusions } from "./deep8";
import { UrgStats, UrgTri } from "./deep6";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { ACTS, DRUGS, INTERACTIONS, LAB_TESTS, SERVICES, fullName, type ServiceId } from "../data";
import { ModuleHead } from "../shell";
import { ago, fcfa, useDemo, type ErCase, type RxLine } from "../store";
import { Badge, Btn, Empty, Field, Input, KV, Kpi, Lines, Modal, Panel, Select, Status, Table, Tabs, Textarea, cx } from "../ui";
import { PatientBanner, PatientPicker, triageInfo } from "./common";
import { HospMouvements, HospSortie } from "./deep4";

const ICD = [["1F40", "Paludisme à Plasmodium falciparum, non compliqué"], ["1F45", "Paludisme grave"], ["3A51", "Drépanocytose avec crise"], ["BA00", "Hypertension artérielle essentielle"], ["5A11", "Diabète de type 2"], ["CA40", "Pneumopathie"], ["1A40", "Gastro-entérite infectieuse"], ["GC08", "Infection urinaire"], ["3A9Z", "Anémie"], ["1B10", "Tuberculose pulmonaire"], ["1C62", "Infection à VIH"], ["8A60", "Épilepsie"], ["JA00", "Grossesse — suivi prénatal"], ["NA00", "Traumatisme crânien léger"]];

function usePatientParam(def = "p1") {
  const sp = useSearchParams();
  return sp.get("p") ?? def;
}

/* ================================================================ Dossier patient */
export function Dossier() {
  const initial = usePatientParam();
  const [pid, setPid] = useState(initial);
  const { patient, visits, labs, rx, invoices } = useDemo();
  const [tab, setTab] = useState("synthese");
  const p = patient(pid);
  const pv = visits.filter((v) => v.patientId === pid).sort((a, b) => a.ago - b.ago);
  const pl = labs.filter((l) => l.patientId === pid);
  const pr = rx.filter((r) => r.patientId === pid);
  const pi = invoices.filter((i) => i.patientId === pid);
  if (!p) return <Empty>Patient introuvable.</Empty>;
  const vit = [...pv].reverse().filter((v) => v.vitals);
  return (
    <>
      <ModuleHead id="dossier" actions={<Link href={`/demo/consultations?p=${pid}`} className="rounded-lg bg-primary px-3.5 py-2 text-sm font-semibold text-white">+ Nouvelle consultation</Link>} />
      <div className="mb-4 max-w-xl"><PatientPicker onPick={(x) => setPid(x.id)} placeholder="Ouvrir un autre dossier…" /></div>
      <PatientBanner p={p} link={false} />
      <div className="mt-5"><Tabs value={tab} onChange={setTab} tabs={[{ id: "synthese", label: "Synthèse" }, { id: "chrono", label: "Chronologie", count: pv.length }, { id: "resultats", label: "Résultats", count: pl.length }, { id: "ordonnances", label: "Ordonnances", count: pr.length }, { id: "imagerie", label: "Imagerie", count: 2 }, { id: "documents", label: "Documents", count: 4 }, { id: "factures", label: "Factures", count: pi.length }, { id: "vaccins", label: "Vaccinations" }, { id: "suivi", label: "Courbes de suivi" }, { id: "acces", label: "Accès au dossier" }]} /></div>
      <div className="mt-5">
        {tab === "synthese" && (
          <div className="grid gap-5 xl:grid-cols-3">
            <Panel title="Problèmes et antécédents">
              <ul className="flex flex-col gap-2 text-sm">
                {p.conditions.length ? p.conditions.map((c) => <li key={c} className="flex justify-between"><span>{c}</span><Badge tone="violet">actif</Badge></li>) : <li className="text-muted">Aucun antécédent chronique</li>}
                <li className="flex justify-between"><span>Vaccination à jour</span><Badge tone="ok">oui</Badge></li>
              </ul>
              <div className="mt-4 text-xs font-semibold uppercase text-muted">Allergies</div>
              <div className="mt-1 flex flex-wrap gap-1.5">{p.allergies.length ? p.allergies.map((a) => <Badge key={a} tone="danger">⚠ {a}</Badge>) : <span className="text-sm text-muted">Aucune allergie connue</span>}</div>
            </Panel>
            <Panel title="Traitements en cours">
              {pr.length ? <ul className="flex flex-col gap-2 text-sm">{pr.flatMap((r) => r.lines).slice(0, 6).map((l, i) => <li key={i}><b>{DRUGS.find((d) => d.code === l.drug)?.name}</b><br /><span className="text-xs text-muted">{l.dose} · {l.freq} · {l.days} j</span></li>)}</ul> : <p className="text-sm text-muted">Aucun traitement en cours.</p>}
            </Panel>
            <Panel title="Dernières constantes">
              {vit.length >= 3 ? <Lines height={150} labels={vit.map((v) => ago(v.ago).replace("il y a ", ""))} series={[{ name: "Température °C", values: vit.map((v) => Number(v.vitals!["T°"])) }]} refLine={{ value: 38, label: "fièvre 38 °C" }} /> : <KV items={Object.entries(vit[vit.length - 1]?.vitals ?? { TA: "—" }).map(([k, v]) => [k === "T°" ? "Température" : k, v])} />}
            </Panel>
            <Panel title="Derniers passages" className="xl:col-span-2" pad={false}>
              <ul className="divide-y divide-line">{pv.slice(0, 5).map((v) => <li key={v.id} className="flex items-center gap-3 px-5 py-3 text-sm"><span className="w-28 text-xs text-muted">{ago(v.ago)}</span><span className="flex-1"><b>{v.type}</b> — {SERVICES.find((s) => s.id === v.service)?.name} · {v.doctor}<br /><span className="text-muted">{v.diagnosis ?? v.reason}{v.icd ? ` (CIM-11 ${v.icd})` : ""}</span></span><Status s={v.status} /></li>)}</ul>
            </Panel>
            <Panel title="Dossier partagé national">
              <p className="text-sm">Ce dossier est synchronisé avec le <b>DPI national</b>. Un médecin d&apos;un autre hôpital équipé voit la synthèse, les allergies et les derniers résultats.</p>
              <div className="mt-3 flex items-center gap-2 text-sm text-ok">● Dernière synchronisation : à l&apos;instant</div>
            </Panel>
          </div>
        )}
        {tab === "chrono" && <Panel pad={false}><ol className="relative ml-6 border-l-2 border-line py-4">{pv.map((v) => <li key={v.id} className="mb-5 ml-5"><span className="absolute -left-[7px] mt-1.5 h-3 w-3 rounded-full border-2 border-surface bg-primary" /><div className="text-xs text-muted">{ago(v.ago)} · {SERVICES.find((s) => s.id === v.service)?.name}</div><div className="font-semibold">{v.type} — {v.diagnosis ?? v.reason}</div><div className="text-sm text-muted">{v.doctor}{v.vitals ? ` · TA ${v.vitals.TA}, T° ${v.vitals["T°"]} °C, SpO2 ${v.vitals.SpO2} %` : ""}</div></li>)}</ol></Panel>}
        {tab === "resultats" && (pl.length ? <div className="grid gap-4 lg:grid-cols-2">{pl.map((l) => <Panel key={l.id} title={l.tests.map((t) => LAB_TESTS.find((x) => x.code === t)?.name).join(", ")} sub={`${l.id} · ${ago(l.ago)} · ${l.by}`} actions={<Status s={l.status} />}>{l.status === "Validé" ? <ResultTable results={l.results} /> : <p className="text-sm text-muted">Résultat en cours.</p>}{l.critical && <div className="mt-3 rounded-lg bg-danger-soft px-3 py-2 text-sm font-semibold text-danger">⚠ Valeur critique : {l.critical}</div>}</Panel>)}</div> : <Empty>Aucun examen de laboratoire.</Empty>)}
        {tab === "ordonnances" && (pr.length ? <div className="grid gap-4 lg:grid-cols-2">{pr.map((r) => <Panel key={r.id} title={`Ordonnance ${r.id}`} sub={`${r.by} · ${ago(r.ago)}`} actions={<Status s={r.status} />}><ul className="text-sm">{r.lines.map((l, i) => <li key={i} className="border-b border-line py-1.5 last:border-0"><b>{DRUGS.find((d) => d.code === l.drug)?.name}</b> — {l.dose}, {l.freq}, {l.days} jours</li>)}</ul></Panel>)}</div> : <Empty>Aucune ordonnance.</Empty>)}
        {tab === "imagerie" && <div className="grid gap-4 md:grid-cols-2">{[["Radiographie thoracique", "Pas d'opacité. Silhouette cardiaque normale.", 12], ["Échographie abdominale", "Splénomégalie modérée. Pas d'épanchement.", 41]].map(([t, c, d]) => <Panel key={t as string} title={t as string} sub={`il y a ${d} j · Dr Mbaye Sarr, radiologue`}><div className="mb-3 grid h-40 place-items-center rounded-xl bg-[#111] text-xs text-white/60">Image DICOM — visionneuse intégrée</div><p className="text-sm">{c as string}</p></Panel>)}</div>}
        {tab === "documents" && <Panel pad={false}><ul className="divide-y divide-line">{["Compte rendu de consultation", "Certificat médical", "Consentement aux soins (signé sur tablette)", "Carte de mutuelle (scan)"].map((d, i) => <li key={d} className="flex items-center justify-between px-5 py-3 text-sm"><span>📄 {d}</span><span className="text-xs text-muted">il y a {(i + 1) * 9} j</span></li>)}</ul></Panel>}
        {tab === "factures" && <Panel pad={false}><Table rows={pi} cols={[{ key: "number", label: "N°" }, { key: "total", label: "Total", render: (i) => fcfa(i.total), align: "right" }, { key: "covered", label: "Part assurée", render: (i) => fcfa(i.covered), align: "right" }, { key: "due", label: "Part patient", render: (i) => fcfa(i.due), align: "right" }, { key: "status", label: "Statut", render: (i) => <Status s={i.status} /> }]} empty="Aucune facture." /></Panel>}
        {tab === "vaccins" && <DossierVaccins p={p} />}
        {tab === "suivi" && <DossierSuivi p={p} />}
        {tab === "acces" && <Panel title="Qui a consulté ce dossier" sub="Journal infalsifiable — exigence de la CDP" pad={false}><Table dense rows={[{ id: "1", who: "Dr Cheikh Fall", role: "Médecin", what: "Lecture et modification", when: "il y a 12 min", why: "Consultation" }, { id: "2", who: "Khady Diouf", role: "Infirmière", what: "Saisie des constantes", when: "il y a 25 min", why: "Soins" }, { id: "3", who: "Moussa Ndiaye", role: "Accueil", what: "Identité seulement", when: "il y a 40 min", why: "Admission" }, { id: "4", who: "Dr Awa Seck", role: "Biologiste", what: "Résultats de laboratoire", when: "il y a 12 j", why: "Validation" }, { id: "5", who: "Dr Ibrahima Kane", role: "Médecin (urgences)", what: "Accès d'urgence — bris de glace", when: "il y a 41 j", why: "Patient inconscient, justifié" }]} cols={[{ key: "who", label: "Personne" }, { key: "role", label: "Rôle" }, { key: "what", label: "Accès" }, { key: "why", label: "Motif", render: (r) => r.why.includes("justifié") ? <Badge tone="warn">{r.why}</Badge> : r.why }, { key: "when", label: "Quand" }]} /></Panel>}
      </div>
    </>
  );
}
export function ResultTable({ results }: { results: Record<string, Record<string, number>> }) {
  return (
    <table className="w-full text-sm"><tbody>
      {Object.entries(results).flatMap(([code, vals]) => { const t = LAB_TESTS.find((x) => x.code === code); return (t?.params ?? []).map((p) => { const v = vals[p.name]; const hi = p.max !== undefined && v > p.max; const lo = p.min !== undefined && v < p.min; return <tr key={code + p.name} className="border-b border-line last:border-0"><td className="py-1.5">{p.name}</td><td className={cx("py-1.5 text-right font-semibold tabular-nums", (hi || lo) && "text-danger")}>{String(v ?? "—").replace(".", ",")} {hi ? "↑" : lo ? "↓" : ""}</td><td className="py-1.5 pl-2 text-muted">{p.unit}</td><td className="py-1.5 text-right text-xs text-muted">{p.min ?? ""}{p.min !== undefined && p.max !== undefined ? "–" : ""}{p.max ?? ""}</td></tr>; }); })}
    </tbody></table>
  );
}

/* ================================================================ Éditeur d'ordonnance (alertes) */
export function RxEditor({ allergies, lines, setLines }: { allergies: string[]; lines: RxLine[]; setLines: (l: RxLine[]) => void }) {
  const [drug, setDrug] = useState("PARA");
  const alerts = useMemo(() => {
    const out: { level: "bloquante" | "majeure" | "modérée"; msg: string }[] = [];
    for (const l of lines) {
      const d = DRUGS.find((x) => x.code === l.drug)!;
      if (allergies.includes("Pénicilline") && ["AMOX"].includes(d.code)) out.push({ level: "bloquante", msg: `${d.name} : allergie à la pénicilline connue chez ce patient` });
      if (allergies.includes("Aspirine") && d.code === "ASP") out.push({ level: "bloquante", msg: `${d.name} : allergie connue` });
      if (d.stock < l.qty) out.push({ level: "modérée", msg: `${d.name} : stock insuffisant à la pharmacie (${d.stock} disponibles)` });
    }
    for (const i of INTERACTIONS) if (lines.some((l) => l.drug === i.a) && lines.some((l) => l.drug === i.b)) out.push({ level: i.level, msg: `Interaction ${DRUGS.find((d) => d.code === i.a)?.name} + ${DRUGS.find((d) => d.code === i.b)?.name} : ${i.msg}` });
    return out;
  }, [lines, allergies]);
  return (
    <div>
      <div className="flex flex-wrap gap-2">
        <Select value={drug} onChange={(e) => setDrug(e.target.value)} className="min-w-64 flex-1">{DRUGS.map((d) => <option key={d.code} value={d.code}>{d.name} ({d.form})</option>)}</Select>
        <Btn v="soft" onClick={() => setLines([...lines, { drug, dose: "1", freq: "matin et soir", days: 5, qty: 10 }])}>+ Ajouter</Btn>
      </div>
      {lines.length > 0 && (
        <ul className="mt-3 divide-y divide-line rounded-xl border border-line">
          {lines.map((l, i) => (
            <li key={i} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
              <b className="min-w-48 flex-1">{DRUGS.find((d) => d.code === l.drug)?.name}</b>
              <Input className="w-16" value={l.dose} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, dose: e.target.value } : x)))} aria-label="Dose" />
              <Select className="w-40" value={l.freq} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, freq: e.target.value } : x)))}><option>le matin</option><option>matin et soir</option><option>3 fois par jour</option><option>si douleur</option></Select>
              <Input className="w-20" type="number" value={l.days} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, days: Number(e.target.value) } : x)))} aria-label="Jours" /><span className="text-xs text-muted">jours</span>
              <button onClick={() => setLines(lines.filter((_, j) => j !== i))} className="px-1 text-danger" aria-label="Retirer">✕</button>
            </li>
          ))}
        </ul>
      )}
      {alerts.map((a, i) => <div key={i} className={cx("mt-2 rounded-lg px-3 py-2 text-sm", a.level === "bloquante" ? "bg-danger text-white" : a.level === "majeure" ? "bg-danger-soft text-danger" : "bg-warn-soft text-warn")}><b>{a.level === "bloquante" ? "⛔ Contre-indication" : "⚠ Alerte"} :</b> {a.msg}</div>)}
    </div>
  );
}

/* ================================================================ Consultation */
function ConsultationsMain() {
  const initial = usePatientParam();
  const { patient, saveConsult, prescribe, orderLab, createInvoice, toast, appointments } = useDemo();
  const [pid, setPid] = useState(initial);
  const p = patient(pid);
  const [v, setV] = useState({ TA: "112/70", "T°": "38.9", Pouls: "104", SpO2: "96", Poids: "58" });
  const [reason, setReason] = useState("Fièvre et douleurs depuis 2 jours");
  const [exam, setExam] = useState("Patiente fébrile, conjonctives pâles, douleurs osseuses diffuses. Pas de signe de gravité respiratoire.");
  const [icdQ, setIcdQ] = useState("");
  const [icd, setIcd] = useState<string[]>(["1F40", "Paludisme à Plasmodium falciparum, non compliqué"]);
  const [lines, setLines] = useState<RxLine[]>([{ drug: "ACT", dose: "4", freq: "matin et soir", days: 3, qty: 24 }, { drug: "PARA", dose: "2", freq: "3 fois par jour", days: 3, qty: 18 }]);
  const [tests, setTests] = useState<string[]>(["NFS", "GE"]);
  const [done, setDone] = useState<null | { rx?: string; lab?: string; inv: number }>(null);
  const blocking = p?.allergies.includes("Pénicilline") && lines.some((l) => l.drug === "AMOX");
  const waiting = appointments.filter((a) => a.status === "Arrivé");
  if (!p) return null;
  const save = () => {
    saveConsult({ patientId: pid, service: "med", doctor: "Dr Cheikh Fall", type: "Consultation", status: "Terminée", reason, diagnosis: icd[1], icd: icd[0], notes: exam, vitals: v });
    const r = lines.length ? prescribe(pid, lines, "med") : undefined;
    const l = tests.length ? orderLab(pid, tests, Number(v["T°"]) >= 39) : undefined;
    const inv = createInvoice(pid, [{ label: ACTS[1].label, qty: 1, price: ACTS[1].price }, ...tests.map((t) => { const x = LAB_TESTS.find((y) => y.code === t)!; return { label: x.name, qty: 1, price: x.price }; })]);
    setDone({ rx: r?.id, lab: l?.id, inv: inv.number });
    toast("Consultation enregistrée : ordonnance envoyée à la pharmacie, examens au laboratoire, facture créée, DPI national mis à jour.");
  };
  return (
    <>
      
      <div className="grid gap-6 xl:grid-cols-[1fr_320px]">
        <div className="flex flex-col gap-5">
          <PatientBanner p={p} />
          {done ? (
            <Panel title="✓ Consultation terminée">
              <p className="text-sm">Une seule saisie a déclenché automatiquement :</p>
              <ul className="mt-3 grid gap-3 sm:grid-cols-2">
                {done.rx && <li><Link href="/demo/pharmacie" className="block rounded-xl border border-line p-4 hover:bg-bg"><b>Ordonnance {done.rx}</b><br /><span className="text-sm text-muted">reçue à la pharmacie →</span></Link></li>}
                {done.lab && <li><Link href="/demo/laboratoire" className="block rounded-xl border border-line p-4 hover:bg-bg"><b>Examens {done.lab}</b><br /><span className="text-sm text-muted">dans la liste du laboratoire →</span></Link></li>}
                <li><Link href="/demo/caisse" className="block rounded-xl border border-line p-4 hover:bg-bg"><b>Facture {done.inv}</b><br /><span className="text-sm text-muted">part assurée et part patient calculées →</span></Link></li>
                <li><Link href="/demo/interoperabilite" className="block rounded-xl border border-line p-4 hover:bg-bg"><b>DPI national et DHIS2</b><br /><span className="text-sm text-muted">mis à jour sans ressaisie →</span></Link></li>
              </ul>
              <Btn v="secondary" className="mt-4" onClick={() => setDone(null)}>Nouvelle consultation</Btn>
            </Panel>
          ) : <>
            <Panel title="Motif et constantes">
              <Field label="Motif de consultation"><Input value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
                {Object.entries(v).map(([k, val]) => <Field key={k} label={k === "T°" ? "Température °C" : k === "TA" ? "Tension" : k === "Poids" ? "Poids kg" : k}><Input value={val} onChange={(e) => setV({ ...v, [k]: e.target.value })} className={cx(k === "T°" && Number(val) >= 38 && "border-danger text-danger font-bold")} /></Field>)}
              </div>
            </Panel>
            <Panel title="Examen clinique et diagnostic">
              <Field label="Observations"><Textarea value={exam} onChange={(e) => setExam(e.target.value)} /></Field>
              <div className="mt-4"><Field label="Diagnostic (CIM-11)"><Input value={icdQ} onChange={(e) => setIcdQ(e.target.value)} placeholder="Rechercher : paludisme, hypertension…" /></Field>
                {icdQ && <ul className="mt-1 rounded-xl border border-line">{ICD.filter(([c, l]) => `${c} ${l}`.toLowerCase().includes(icdQ.toLowerCase())).slice(0, 5).map(([c, l]) => <li key={c}><button className="w-full px-3 py-2 text-left text-sm hover:bg-primary-soft" onClick={() => { setIcd([c, l]); setIcdQ(""); }}><b className="font-mono">{c}</b> {l}</button></li>)}</ul>}
                <div className="mt-2"><Badge tone="primary">{icd[0]} — {icd[1]}</Badge></div>
              </div>
            </Panel>
            <Panel title="Ordonnance" sub="Contrôle automatique des allergies, des interactions et du stock">
              <RxEditor allergies={p.allergies} lines={lines} setLines={setLines} />
              <p className="mt-3 text-xs text-muted">Astuce de démonstration : ajoutez « Amoxicilline » pour Aminata Diop, allergique à la pénicilline.</p>
            </Panel>
            <Panel title="Examens complémentaires">
              <div className="flex flex-wrap gap-2">{LAB_TESTS.map((t) => <button key={t.code} onClick={() => setTests(tests.includes(t.code) ? tests.filter((x) => x !== t.code) : [...tests, t.code])} className={cx("rounded-full border px-3 py-1.5 text-sm", tests.includes(t.code) ? "border-primary bg-primary text-white" : "border-line hover:bg-bg")}>{t.name}</button>)}</div>
            </Panel>
            <div className="flex flex-wrap items-center gap-3">
              <Btn onClick={save} disabled={!!blocking}>Valider la consultation</Btn>
              {blocking && <span className="text-sm font-semibold text-danger">Retirez le médicament contre-indiqué pour valider.</span>}
            </div>
          </>}
        </div>
        <div className="flex flex-col gap-5">
          <Panel title="Salle d'attente" sub={`${waiting.length} patient(s) arrivé(s)`}>
            <ul className="flex flex-col gap-2">{waiting.map((a) => { const x = patient(a.patientId); return x && <li key={a.id}><button onClick={() => { setPid(x.id); setDone(null); }} className={cx("w-full rounded-lg border px-3 py-2 text-left text-sm", x.id === pid ? "border-primary bg-primary-soft" : "border-line hover:bg-bg")}><b>{fullName(x)}</b><br /><span className="text-xs text-muted">{a.time} · {a.reason}</span></button></li>; })}</ul>
            <div className="mt-3"><PatientPicker onPick={(x) => { setPid(x.id); setDone(null); }} placeholder="Autre patient…" /></div>
          </Panel>
          <Panel title="Aide à la décision"><p className="text-sm">Fièvre ≥ 38,5 °C chez une patiente drépanocytaire : protocole national paludisme + recherche de syndrome thoracique aigu.</p><Link href="/demo/aide-decision" className="mt-2 inline-block text-sm font-semibold text-primary">Voir le protocole →</Link></Panel>
        </div>
      </div>
    </>
  );
}

/* ================================================================ Prescription */
export function Prescription() {
  const { rx, patient } = useDemo();
  const [lines, setLines] = useState<RxLine[]>([{ drug: "HEP", dose: "1", freq: "matin et soir", days: 7, qty: 14 }, { drug: "MGSO", dose: "1", freq: "le matin", days: 2, qty: 2 }, { drug: "OXY", dose: "1", freq: "si douleur", days: 1, qty: 1 }]);
  return (
    <>
      <ModuleHead id="prescription" />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi label="Prescriptions électroniques" value="100 %" hint="plus d'ordonnance manuscrite" tone="ok" />
        <Kpi label="Alertes affichées ce mois" value="214" />
        <Kpi label="Contre-indications évitées" value="38" tone="ok" />
        <Kpi label="Délai pharmacie" value="18 min" hint="de la prescription à la dispensation" />
      </div>
      <div className="grid gap-6 xl:grid-cols-2">
        <Panel title="Testez le contrôle des interactions" sub="Patient fictif sans allergie"><RxEditor allergies={[]} lines={lines} setLines={setLines} /></Panel>
        <Panel title="Dernières ordonnances" pad={false}>
          <Table dense rows={rx} pageSize={8} cols={[{ key: "id", label: "N°" }, { key: "p", label: "Patient", render: (r) => { const x = patient(r.patientId); return x ? fullName(x) : ""; } }, { key: "n", label: "Lignes", render: (r) => r.lines.length, align: "right" }, { key: "by", label: "Prescripteur" }, { key: "status", label: "Statut", render: (r) => <Status s={r.status} /> }]} />
        </Panel>
      </div>
    </>
  );
}

/* ================================================================ Urgences */
function UrgencesMain() {
  const { er, patient, erMove, erAdd, toast } = useDemo();
  const [nouveau, setNouveau] = useState(false);
  const [np, setNp] = useState<string | null>(null);
  const [tri, setTri] = useState<ErCase["triage"]>(3);
  const [cpl, setCpl] = useState("Douleur abdominale aiguë");
  const cols: ErCase["status"][] = ["Attente", "En soins", "Observation", "Orienté"];
  const next: Record<string, ErCase["status"]> = { Attente: "En soins", "En soins": "Observation", Observation: "Orienté" };
  const targetMin: Record<number, number> = { 1: 0, 2: 10, 3: 30, 4: 60, 5: 120 };
  return (
    <>
      <div className="mb-4 flex justify-end"><Btn onClick={() => setNouveau(true)}>+ Nouvelle arrivée</Btn></div>
      <div className="mb-5 flex flex-wrap gap-2">{[1, 2, 3, 4, 5].map((t) => <span key={t} className="flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1 text-xs"><span className="h-3 w-3 rounded-full" style={{ background: triageInfo[t].color }} />{triageInfo[t].label} · délai {triageInfo[t].max}</span>)}</div>
      <div className="grid gap-4 lg:grid-cols-4">
        {cols.map((c) => {
          const list = er.filter((e) => e.status === c).sort((a, b) => a.triage - b.triage || b.ago - a.ago);
          return (
            <div key={c} className="rounded-2xl border border-line bg-surface">
              <div className="flex items-center justify-between border-b border-line px-4 py-3"><b className="text-sm">{c}</b><span className="rounded-full bg-bg px-2 text-xs font-semibold">{list.length}</span></div>
              <div className="flex max-h-[640px] flex-col gap-2 overflow-y-auto p-3">
                {list.map((e) => { const p = patient(e.patientId); const late = c === "Attente" && e.ago > targetMin[e.triage]; return p && (
                  <div key={e.id} className="rounded-xl border border-line bg-surface p-3 shadow-sm" style={{ borderLeft: `5px solid ${triageInfo[e.triage].color}` }}>
                    <div className="flex items-start justify-between gap-2"><Link href={`/demo/dossier?p=${p.id}`} className="text-sm font-bold hover:text-primary">{fullName(p)}</Link><span className="text-xs font-bold" style={{ color: triageInfo[e.triage].color }}>N{e.triage}</span></div>
                    <div className="text-xs text-muted">{p.age} ans · {e.box ?? "sans box"}</div>
                    <div className="mt-1 text-sm">{e.complaint}</div>
                    <div className={cx("mt-1 text-xs", late ? "font-bold text-danger" : "text-muted")}>{late ? "⏱ délai dépassé · " : ""}arrivé {ago(e.ago)}</div>
                    {e.orientation && <div className="mt-1 text-xs text-muted">→ {e.orientation}</div>}
                    {next[c] && <div className="mt-2 flex gap-1.5">
                      {c === "Observation" ? <><Btn sm onClick={() => { erMove(e.id, "Orienté", "Hospitalisation — médecine"); toast("Orienté en médecine : lit demandé"); }}>Hospitaliser</Btn><Btn sm v="secondary" onClick={() => erMove(e.id, "Orienté", "Retour à domicile")}>Sortie</Btn></>
                        : <Btn sm onClick={() => erMove(e.id, next[c])}>{c === "Attente" ? "Prendre en charge" : "Mettre en observation"}</Btn>}
                    </div>}
                  </div>); })}
                {list.length === 0 && <p className="py-6 text-center text-xs text-muted">Aucun patient</p>}
              </div>
            </div>
          );
        })}
      </div>
      <Modal open={nouveau} onClose={() => setNouveau(false)} title="Nouvelle arrivée aux urgences" footer={<Btn disabled={!np} onClick={() => { erAdd(np!, tri, cpl); setNouveau(false); setNp(null); toast("Patient enregistré et trié"); }}>Enregistrer</Btn>}>
        <div className="grid gap-4">
          <Field label="Patient">{np ? <PatientBanner p={patient(np)!} compact link={false} /> : <PatientPicker onPick={(x) => setNp(x.id)} />}</Field>
          <Field label="Motif"><Input value={cpl} onChange={(e) => setCpl(e.target.value)} /></Field>
          <Field label="Niveau de tri"><div className="grid grid-cols-5 gap-2">{([1, 2, 3, 4, 5] as const).map((t) => <button key={t} onClick={() => setTri(t)} className={cx("rounded-lg border-2 py-2 text-sm font-bold", tri === t ? "text-white" : "bg-surface")} style={{ borderColor: triageInfo[t].color, background: tri === t ? triageInfo[t].color : undefined, color: tri === t ? "#fff" : triageInfo[t].color }}>N{t}</button>)}</div><span className="text-xs text-muted">{triageInfo[tri].label} — délai cible {triageInfo[tri].max}</span></Field>
        </div>
      </Modal>
    </>
  );
}

/* ================================================================ Hospitalisation */
export function Hospitalisation() {
  const [svc, setSvc] = useState<ServiceId>("med");
  const [tab, setTab] = useState("soins");
  return (
    <>
      <ModuleHead id="hospitalisation" actions={<Select value={svc} onChange={(e) => setSvc(e.target.value as ServiceId)} className="w-auto">{SERVICES.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>} />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "soins", label: "Plan de soins et transmissions" }, { id: "mouvements", label: "Mouvements du jour" }, { id: "sortie", label: "Préparer une sortie" }, { id: "app", label: "Application mobile des soignants" }]} />
      <div className="mt-5">{tab === "soins" ? <HospSoins svc={svc} /> : tab === "mouvements" ? <HospMouvements svc={svc} /> : tab === "app" ? <AppSoignant /> : <HospSortie svc={svc} />}</div>
    </>
  );
}
function HospSoins({ svc }: { svc: ServiceId }) {
  const { beds, patient, toast } = useDemo();
  const inpatients = beds.filter((b) => b.service === svc && b.status === "Occupé").slice(0, 10);
  const [done, setDone] = useState<Record<string, boolean>>({});
  const tasks = ["08:00 Constantes", "08:30 Traitement du matin", "12:00 Glycémie capillaire", "14:00 Pansement", "18:00 Constantes", "20:00 Traitement du soir"];
  const [note, setNote] = useState("");
  const [notes, setNotes] = useState([{ who: "Khady Diouf (nuit)", text: "Lit 4 : fièvre à 39,2 °C à 3 h, paracétamol donné, médecin de garde prévenu.", t: "06:45" }, { who: "Ousmane Faye (nuit)", text: "Lit 9 : nuit calme, diurèse correcte.", t: "06:30" }]);
  return (
    <>
            <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <Panel title="Plan de soins du jour" sub={`${inpatients.length} patients hospitalisés`} pad={false}>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-bg/70 text-[11px] uppercase text-muted"><tr><th className="px-4 py-2 text-left">Lit · patient</th><th className="px-2 py-2 text-left">Score d&apos;alerte</th>{tasks.map((t) => <th key={t} className="px-2 py-2 text-center">{t.slice(0, 5)}<br /><span className="normal-case">{t.slice(6)}</span></th>)}</tr></thead>
              <tbody className="divide-y divide-line">
                {inpatients.map((b, i) => { const p = patient(b.patientId!); const news = [1, 0, 5, 2, 0, 1, 3, 0, 6, 1][i]; return p && (
                  <tr key={b.id}><td className="px-4 py-2"><b>Lit {b.number}</b> · <Link href={`/demo/dossier?p=${p.id}`} className="hover:text-primary">{fullName(p)}</Link><div className="text-xs text-muted">J{b.days}</div></td>
                    <td className="px-2"><Badge tone={news >= 5 ? "danger" : news >= 3 ? "warn" : "ok"}>NEWS {news}</Badge></td>
                    {tasks.map((t, k) => { const key = `${b.id}-${k}`; const isDone = done[key] ?? k < 2; return <td key={t} className="px-2 text-center"><button onClick={() => setDone({ ...done, [key]: !isDone })} className={cx("h-7 w-7 rounded-md border text-xs", isDone ? "border-ok bg-ok text-white" : "border-line hover:bg-bg")} aria-label={t}>{isDone ? "✓" : ""}</button></td>; })}
                  </tr>); })}
              </tbody>
            </table>
          </div>
        </Panel>
        <Panel title="Transmissions infirmières">
          <div className="flex gap-2"><Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ajouter une transmission…" /><Btn disabled={!note} onClick={() => { setNotes([{ who: "Khady Diouf", text: note, t: "maintenant" }, ...notes]); setNote(""); toast("Transmission enregistrée"); }}>Ajouter</Btn></div>
          <ul className="mt-4 flex flex-col gap-3">{notes.map((n, i) => <li key={i} className="rounded-xl bg-bg p-3 text-sm"><div className="text-xs text-muted">{n.t} · {n.who}</div>{n.text}</li>)}</ul>
          <div className="mt-4 rounded-xl border border-danger/30 bg-danger-soft p-3 text-sm text-danger"><b>Alerte NEWS ≥ 5</b> : 2 patients à réévaluer par le médecin dans l&apos;heure.</div>
        </Panel>
      </div>
    </>
  );
}

/* ================================================================ Circuit du médicament au lit */
function AdministrationMain() {
  const { toast } = useDemo();
  const rows = [
    { lit: "Lit 3 · Fatou SARR", drug: "Ceftriaxone 1 g IV", hours: ["08:00", "20:00"] },
    { lit: "Lit 3 · Fatou SARR", drug: "Paracétamol 1 g", hours: ["08:00", "14:00", "20:00"] },
    { lit: "Lit 5 · Modou GUEYE", drug: "Insuline 10 UI", hours: ["07:30", "12:30", "19:30"] },
    { lit: "Lit 7 · Awa NIANG", drug: "Artésunate 120 mg IV", hours: ["08:00", "20:00"] },
    { lit: "Lit 9 · Ibrahima BA", drug: "Héparine 5000 UI", hours: ["08:00", "20:00"] },
    { lit: "Lit 11 · Coumba FAYE", drug: "Amlodipine 5 mg", hours: ["08:00"] },
  ];
  const H = ["07:30", "08:00", "12:30", "14:00", "19:30", "20:00"];
  const [given, setGiven] = useState<Record<string, "ok" | "late">>({ "0-08:00": "ok", "1-08:00": "ok", "2-07:30": "ok", "3-08:00": "late" });
  const [scan, setScan] = useState<null | { r: number; h: string; step: number }>(null);
  return (
    <>
      
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi label="Doses prévues aujourd'hui" value="148" />
        <Kpi label="Administrées et tracées" value="61" tone="ok" />
        <Kpi label="En retard de plus de 1 h" value="3" tone="warn" />
        <Kpi label="Erreurs évitées par code-barres" value="5" hint="ce mois" tone="ok" />
      </div>
      <Panel title="Plan d'administration — Médecine interne" sub="Cliquez sur une dose pour simuler le double contrôle par code-barres" pad={false}>
        <div className="overflow-x-auto"><table className="w-full text-sm">
          <thead className="bg-bg/70 text-[11px] uppercase text-muted"><tr><th className="px-4 py-2 text-left">Patient</th><th className="px-4 py-2 text-left">Médicament</th>{H.map((h) => <th key={h} className="px-2 py-2">{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-line">{rows.map((r, i) => <tr key={i}><td className="px-4 py-2 font-semibold">{r.lit}</td><td className="px-4 py-2">{r.drug}</td>{H.map((h) => { const due = r.hours.includes(h); const st = given[`${i}-${h}`]; return <td key={h} className="px-2 py-2 text-center">{due && (st ? <span className={cx("inline-block rounded-md px-2 py-1 text-xs font-bold", st === "ok" ? "bg-ok-soft text-ok" : "bg-warn-soft text-warn")}>{st === "ok" ? "✓ donné" : "✓ en retard"}</span> : <Btn sm v="soft" onClick={() => setScan({ r: i, h, step: 0 })}>Scanner</Btn>)}</td>; })}</tr>)}</tbody>
        </table></div>
      </Panel>
      <Modal open={!!scan} onClose={() => setScan(null)} title="Double contrôle au lit du patient" footer={scan && scan.step >= 2 ? <Btn onClick={() => { setGiven({ ...given, [`${scan.r}-${scan.h}`]: "ok" }); setScan(null); toast("Dose administrée et tracée"); }}>Confirmer l&apos;administration</Btn> : <Btn onClick={() => scan && setScan({ ...scan, step: scan.step + 1 })}>{scan?.step === 0 ? "Scanner le bracelet du patient" : "Scanner le médicament"}</Btn>}>
        {scan && <ol className="flex flex-col gap-3 text-sm">
          <li className={cx("rounded-xl border p-3", scan.step >= 1 ? "border-ok/40 bg-ok-soft" : "border-line")}>1. Bracelet patient {scan.step >= 1 && <b className="text-ok">✓ {rows[scan.r].lit}</b>}</li>
          <li className={cx("rounded-xl border p-3", scan.step >= 2 ? "border-ok/40 bg-ok-soft" : "border-line")}>2. Médicament {scan.step >= 2 && <b className="text-ok">✓ {rows[scan.r].drug}, lot L2614, bonne dose, bonne heure</b>}</li>
          <li className="rounded-xl border border-line p-3">3. Administration tracée avec l&apos;heure et le nom de l&apos;infirmier</li>
        </ol>}
      </Modal>
    </>
  );
}

export function Urgences() {
  const [tab, setTab] = useState("main");
  return (
    <>
      <ModuleHead id="urgences" />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "main", label: "Tableau des urgences" }, { id: "tri", label: "Fiche de tri" }, { id: "stats", label: "Statistiques" }]} />
      <div className="mt-5">{tab === "tri" ? <UrgTri /> : tab === "stats" ? <UrgStats /> : <UrgencesMain />}</div>
    </>
  );
}

export function Consultations() {
  const [tab, setTab] = useState("main");
  return (
    <>
      <ModuleHead id="consultations" />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "main", label: "Consultation" }, { id: "docs", label: "Certificats et courriers" }, { id: "stats", label: "Statistiques" }]} />
      <div className="mt-5">{tab === "docs" ? <DocsMedicaux /> : tab === "stats" ? <ConsultStats /> : <ConsultationsMain />}</div>
    </>
  );
}

export function Administration() {
  const [tab, setTab] = useState("main");
  return (
    <>
      <ModuleHead id="administration" />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "main", label: "Plan d'administration" }, { id: "perf", label: "Perfusions et pousse-seringues" }, { id: "risque", label: "Médicaments à haut risque" }]} />
      <div className="mt-5">{tab === "perf" ? <Perfusions /> : tab === "risque" ? <MedRisque /> : <AdministrationMain />}</div>
    </>
  );
}
