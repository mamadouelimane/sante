"use client";
import { useState } from "react";
import { SERVICES, doctorsOf, fullName } from "../data";
import { useDemo, type ErCase } from "../store";
import { Badge, Bars, Btn, Donut, Field, HBars, Input, KV, Kpi, Lines, Panel, Progress, Select, Status, Table, cx } from "../ui";
import { PatientBanner, PatientPicker, triageInfo } from "./common";

/* ================================================================ Urgences : tri et statistiques */
export function UrgTri() {
  const { erAdd, patient, toast } = useDemo();
  const [pid, setPid] = useState<string | null>(null);
  const [v, setV] = useState({ motif: "Douleur thoracique", fc: 118, tas: 92, spo2: 93, t: 37.4, eva: 7, conscience: "Normale" });
  const lvl = ((): ErCase["triage"] => {
    if (v.conscience === "Inconsciente" || v.spo2 < 85 || v.tas < 80) return 1;
    if (v.spo2 < 92 || v.fc > 130 || v.tas < 90 || v.eva >= 8 || /thoracique|AVC|convulsion/i.test(v.motif)) return 2;
    if (v.t >= 39 || v.eva >= 5 || v.fc > 110) return 3;
    if (v.eva >= 2) return 4;
    return 5;
  })();
  const p = pid ? patient(pid) : undefined;
  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
      <Panel title="Fiche de tri à l'arrivée" sub="L'infirmier d'accueil saisit le motif et les constantes : le niveau est proposé automatiquement">
        <Field label="Patient">{p ? <PatientBanner p={p} compact link={false} /> : <PatientPicker onPick={(x) => setPid(x.id)} />}</Field>
        <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
          <Field label="Motif" className="col-span-2"><Select value={v.motif} onChange={(e) => setV({ ...v, motif: e.target.value })}>{["Douleur thoracique", "Détresse respiratoire", "Fièvre", "Douleur abdominale", "Traumatisme d'un membre", "Suspicion d'AVC", "Convulsion", "Plaie simple"].map((x) => <option key={x}>{x}</option>)}</Select></Field>
          <Field label="Conscience"><Select value={v.conscience} onChange={(e) => setV({ ...v, conscience: e.target.value })}><option>Normale</option><option>Confuse</option><option>Inconsciente</option></Select></Field>
          <Field label="Douleur (0 à 10)"><Input type="number" min={0} max={10} value={v.eva} onChange={(e) => setV({ ...v, eva: Number(e.target.value) })} /></Field>
          <Field label="Fréquence cardiaque"><Input type="number" value={v.fc} onChange={(e) => setV({ ...v, fc: Number(e.target.value) })} /></Field>
          <Field label="TA systolique"><Input type="number" value={v.tas} onChange={(e) => setV({ ...v, tas: Number(e.target.value) })} /></Field>
          <Field label="SpO2 (%)"><Input type="number" value={v.spo2} onChange={(e) => setV({ ...v, spo2: Number(e.target.value) })} /></Field>
          <Field label="Température"><Input type="number" step="0.1" value={v.t} onChange={(e) => setV({ ...v, t: Number(e.target.value) })} /></Field>
        </div>
      </Panel>
      <Panel title="Niveau de tri proposé">
        <div className="rounded-2xl p-5 text-center text-white" style={{ background: triageInfo[lvl].color }}><div className="text-5xl font-black">N{lvl}</div><div className="font-semibold">{triageInfo[lvl].label}</div><div className="text-sm opacity-90">à voir dans un délai de {triageInfo[lvl].max}</div></div>
        <p className="mt-3 text-xs text-muted">L&apos;infirmier peut modifier le niveau ; toute modification est justifiée et tracée.</p>
        <Btn className="mt-3 w-full" disabled={!pid} onClick={() => { erAdd(pid!, lvl, v.motif); toast(`Patient trié niveau ${lvl} et placé dans la file des urgences`); setPid(null); }}>Enregistrer et placer dans la file</Btn>
      </Panel>
    </div>
  );
}
export function UrgStats() {
  const H = ["0h", "2h", "4h", "6h", "8h", "10h", "12h", "14h", "16h", "18h", "20h", "22h"];
  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <Panel title="Arrivées selon l'heure (moyenne sur 30 jours)"><Bars values={[4, 3, 2, 3, 9, 14, 13, 12, 11, 13, 10, 7]} labels={H} /></Panel>
      <Panel title="Délai avant le premier médecin, par niveau (minutes)"><table className="w-full text-sm"><thead className="text-xs uppercase text-muted"><tr><th className="py-1.5 text-left">Niveau</th><th className="text-right">Délai réel</th><th className="text-right">Cible</th><th /></tr></thead><tbody className="divide-y divide-line">{([[1, 0, 0], [2, 9, 10], [3, 34, 30], [4, 52, 60], [5, 88, 120]] as const).map(([n, r, c]) => <tr key={n}><td className="py-2"><span className="mr-2 inline-block h-3 w-3 rounded-full" style={{ background: triageInfo[n].color }} />N{n} — {triageInfo[n].label}</td><td className="text-right font-semibold">{r}</td><td className="text-right text-muted">{c}</td><td className="text-right">{r <= c ? <Badge tone="ok">✓</Badge> : <Badge tone="warn">dépassé</Badge>}</td></tr>)}</tbody></table></Panel>
      <Panel title="Orientation après les urgences"><Donut parts={[{ label: "Retour à domicile", value: 64 }, { label: "Hospitalisation", value: 27 }, { label: "Transfert", value: 5 }, { label: "Parti sans être vu", value: 3 }, { label: "Décès", value: 1 }]} center="64 %" sub="retour à domicile" /></Panel>
      <Panel title="Durée moyenne de passage (heures)"><Lines labels={["Déc", "Jan", "Fév", "Mar", "Avr", "Mai", "Juin", "Juil", "Août", "Sep", "Oct", "Nov"]} series={[{ name: "Durée de passage", values: [6.8, 6.5, 6.6, 6.1, 5.9, 5.6, 5.2, 5.0, 4.8, 4.6, 4.4, 4.2] }]} refLine={{ value: 4, label: "objectif 4 h" }} /></Panel>
    </div>
  );
}

/* ================================================================ Bloc : programmation, salle de réveil, consommables */
export function BlocProgramme() {
  const { toast } = useDemo();
  const [dem, setDem] = useState([["Fatou SARR", "Cholécystectomie", "Chirurgie générale", "Dr Ousmane Ka", "Programmée", "2 h"], ["Mamadou BA", "Cure de hernie inguinale", "Chirurgie générale", "Dr Ousmane Ka", "Programmée", "1 h"], ["Aïda NIANG", "Césarienne programmée", "Gynécologie", "Dr Ndèye Sow", "Urgente", "1 h"], ["Ibrahima FAYE", "Ostéosynthèse du fémur", "Orthopédie", "Dr Lamine Diatta", "Urgente", "3 h"], ["Coumba DIOUF", "Thyroïdectomie", "ORL", "Dr Awa Kane", "Programmée", "2 h 30"]].map((r, i) => ({ id: String(i), p: r[0], acte: r[1], spec: r[2], chir: r[3], prio: r[4], duree: r[5], st: "À programmer", salle: "", jour: "" })));
  const [f, setF] = useState<Record<string, { salle: string; jour: string }>>({});
  return (
    <Panel pad={false} title="Demandes d'intervention à programmer" sub="Bilan préopératoire, consultation d'anesthésie et consentement vérifiés avant la programmation">
      <Table rows={dem} cols={[{ key: "p", label: "Patient", render: (x) => <b>{x.p}</b> }, { key: "acte", label: "Intervention" }, { key: "chir", label: "Chirurgien" }, { key: "duree", label: "Durée prévue" }, { key: "prio", label: "Priorité", render: (x) => <Badge tone={x.prio === "Urgente" ? "danger" : "neutral"}>{x.prio}</Badge> }, { key: "pre", label: "Pré-requis", render: (x) => x.id === "3" ? <Badge tone="warn">bilan sanguin manquant</Badge> : <Badge tone="ok">✓ complets</Badge> },
        { key: "a", label: "", render: (x) => x.st === "Programmée" ? <Badge tone="ok">{x.salle} · {x.jour}</Badge> : <span className="flex gap-1"><Select className="w-24" value={f[x.id]?.salle ?? "Bloc 1"} onChange={(e) => setF({ ...f, [x.id]: { salle: e.target.value, jour: f[x.id]?.jour ?? "Mar 17" } })}>{["Bloc 1", "Bloc 2", "Bloc 3"].map((s) => <option key={s}>{s}</option>)}</Select><Select className="w-24" value={f[x.id]?.jour ?? "Mar 17"} onChange={(e) => setF({ ...f, [x.id]: { salle: f[x.id]?.salle ?? "Bloc 1", jour: e.target.value } })}>{["Mar 17", "Mer 18", "Jeu 19"].map((s) => <option key={s}>{s}</option>)}</Select><Btn sm disabled={x.id === "3"} onClick={() => { setDem(dem.map((y) => (y.id === x.id ? { ...y, st: "Programmée", salle: f[x.id]?.salle ?? "Bloc 1", jour: f[x.id]?.jour ?? "Mar 17" } : y))); toast("Intervention programmée : patient, anesthésiste et pharmacie prévenus"); }}>Programmer</Btn></span> }]} />
    </Panel>
  );
}
type Rev = { id: string; p: string; acte: string; arr: string; act: number; resp: number; circ: number; cons: number; col: number };
export function BlocSSPI() {
  const { toast } = useDemo();
  const [rv, setRv] = useState<Rev[]>([{ id: "1", p: "Mamadou SY", acte: "Appendicectomie", arr: "il y a 25 min", act: 1, resp: 2, circ: 2, cons: 1, col: 2 }, { id: "2", p: "Aminata FAYE", acte: "Césarienne", arr: "il y a 50 min", act: 2, resp: 2, circ: 2, cons: 2, col: 2 }, { id: "3", p: "Oumar DIOP", acte: "Ostéosynthèse", arr: "il y a 10 min", act: 0, resp: 1, circ: 1, cons: 1, col: 1 }]);
  const score = (r: Rev) => r.act + r.resp + r.circ + r.cons + r.col;
  const crit: [keyof Rev, string][] = [["act", "Motricité"], ["resp", "Respiration"], ["circ", "Circulation"], ["cons", "Conscience"], ["col", "Coloration / SpO2"]];
  return (
    <div className="grid gap-4 lg:grid-cols-3">{rv.map((r) => { const s = score(r); return (
      <Panel key={r.id} title={r.p} sub={`${r.acte} · arrivé ${r.arr}`} actions={<Badge tone={s >= 9 ? "ok" : s >= 7 ? "warn" : "danger"}>Aldrete {s}/10</Badge>}>
        <ul className="flex flex-col gap-2 text-sm">{crit.map(([k, l]) => <li key={k} className="flex items-center justify-between"><span>{l}</span><span className="flex gap-1">{[0, 1, 2].map((n) => <button key={n} onClick={() => setRv(rv.map((y) => (y.id === r.id ? { ...y, [k]: n } : y)))} className={cx("h-7 w-7 rounded-md border text-xs font-bold", r[k] === n ? "border-primary bg-primary text-white" : "border-line")}>{n}</button>)}</span></li>)}</ul>
        <Btn className="mt-3 w-full" disabled={s < 9} onClick={() => { setRv(rv.filter((y) => y.id !== r.id)); toast(`${r.p} sort de la salle de réveil vers son service`); }}>{s >= 9 ? "Autoriser la sortie" : "Score insuffisant (9 requis)"}</Btn>
      </Panel>); })}{rv.length === 0 && <p className="text-sm text-muted">Salle de réveil vide.</p>}</div>
  );
}
export function BlocConso() {
  const rows = [["14/11", "Laparotomie — Moussa SOW", "Fils de suture × 6, compresses × 40, drain × 1", "—", "48 500"], ["14/11", "Ostéosynthèse — Omar DIENG", "Clou fémoral (lot 22-A118), vis × 4", "Implant tracé", "312 000"], ["13/11", "Césarienne — Awa FALL", "Kit césarienne × 1, fils × 4", "—", "36 000"], ["13/11", "Thyroïdectomie — Coumba DIOUF", "Bistouri ultrasonique (usage unique)", "—", "95 000"]].map((r, i) => ({ id: String(i), d: r[0], i: r[1], c: r[2], t: r[3], m: r[4] }));
  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
      <Panel pad={false} title="Consommables et implants par intervention" sub="Scannés au bloc : le stock baisse, le coût s'ajoute au séjour, l'implant est rattaché au patient"><Table rows={rows} cols={[{ key: "d", label: "Date" }, { key: "i", label: "Intervention", render: (x) => <b>{x.i}</b> }, { key: "c", label: "Consommés" }, { key: "t", label: "Traçabilité", render: (x) => x.t === "—" ? "—" : <Badge tone="violet">{x.t}</Badge> }, { key: "m", label: "Coût (FCFA)", align: "right" }]} /></Panel>
      <Panel title="Indicateurs du bloc"><KV items={[["Taux d'occupation des salles", "82 %"], ["Retard au premier patient", "14 min"], ["Interventions annulées le jour même", "4 %"], ["Délai entre deux patients", "28 min"]]} /></Panel>
    </div>
  );
}

/* ================================================================ Maternité : suivi prénatal et nouveau-nés */
export function MatCPN() {
  const { toast } = useDemo();
  const rows = [["Aïssatou DIALLO", "26 ans", 32, 3, "Anémie (Hb 9,8)", "18/11"], ["Mariama SY", "24 ans", 34, 4, "Pré-éclampsie", "Hospitalisée"], ["Ndèye NDIAYE", "31 ans", 22, 2, "—", "02/12"], ["Khady FALL", "38 ans", 28, 2, "Âge > 35 ans, diabète", "20/11"], ["Rama CISSÉ", "19 ans", 14, 1, "Première grossesse", "10/12"], ["Seynabou GUEYE", "29 ans", 37, 4, "Utérus cicatriciel", "17/11"]].map((r, i) => ({ id: String(i), n: r[0] as string, a: r[1] as string, sa: r[2] as number, cpn: r[3] as number, risque: r[4] as string, rdv: r[5] as string }));
  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
      <Panel pad={false} title="Femmes enceintes suivies"><Table rows={rows} cols={[{ key: "n", label: "Patiente", render: (x) => <span><b>{x.n}</b><br /><span className="text-xs text-muted">{x.a}</span></span> }, { key: "sa", label: "Terme", render: (x) => `${x.sa} SA`, align: "right" }, { key: "cpn", label: "Consultations prénatales", render: (x) => <div className="flex gap-1">{[1, 2, 3, 4].map((k) => <span key={k} className={cx("rounded px-1.5 text-[11px] font-bold", x.cpn >= k ? "bg-ok text-white" : "bg-bg text-muted")}>CPN{k}</span>)}</div> }, { key: "risque", label: "Facteurs de risque", render: (x) => x.risque === "—" ? "—" : <Badge tone="warn">{x.risque}</Badge> }, { key: "rdv", label: "Prochain rendez-vous" }, { key: "a2", label: "", render: (x) => x.rdv !== "Hospitalisée" ? <Btn sm v="soft" onClick={() => toast(`Rappel SMS envoyé à ${x.n} pour sa consultation du ${x.rdv}`)}>Rappel</Btn> : null }]} /></Panel>
      <Panel title="Plan d'accouchement"><p className="text-sm">Pour chaque grossesse à risque, le lieu d&apos;accouchement est décidé à l&apos;avance (maternité de référence) et la patiente est rappelée à 36 SA.</p><div className="mt-3"><Progress value={71} tone="warn" /><p className="mt-1 text-xs text-muted">71 % des femmes atteignent 4 consultations prénatales.</p></div></Panel>
    </div>
  );
}
export function MatNN() {
  const { toast } = useDemo();
  const [nn, setNn] = useState([["Fille de Awa FALL", "15/11 05:20", "3,10 kg", "9/10", "BCG, Polio 0", "À déclarer"], ["Garçon de Fatou DIOP", "14/11 22:45", "3,45 kg", "8/10", "BCG, Polio 0", "Déclaré"], ["Fille de Bineta SOW", "14/11 13:10", "2,30 kg", "7/9", "En attente (petit poids)", "Déclaré"], ["Garçon de Khady BA", "13/11 08:05", "3,80 kg", "10/10", "BCG, Polio 0", "Déclaré"]].map((r, i) => ({ id: String(i), n: r[0], h: r[1], p: r[2], apgar: r[3], vac: r[4], st: r[5] })));
  return (
    <Panel pad={false} title="Nouveau-nés" sub="Naissance déclarée à l'état civil depuis la maternité ; vaccins de naissance enregistrés dans le carnet électronique"><Table rows={nn} cols={[{ key: "n", label: "Nouveau-né", render: (x) => <b>{x.n}</b> }, { key: "h", label: "Naissance" }, { key: "p", label: "Poids", render: (x) => <span className={cx(x.p.startsWith("2,") && "font-bold text-warn")}>{x.p}</span> }, { key: "apgar", label: "Apgar (1 / 5 min)" }, { key: "vac", label: "Vaccins" }, { key: "st", label: "État civil", render: (x) => <Status s={x.st === "Déclaré" ? "Envoyé" : "À envoyer"} /> }, { key: "a", label: "", render: (x) => x.st === "À déclarer" ? <Btn sm onClick={() => { setNn(nn.map((y) => (y.id === x.id ? { ...y, st: "Déclaré" } : y))); toast("Déclaration de naissance transmise à l'état civil ; acte disponible pour la famille"); }}>Déclarer</Btn> : null }]} /></Panel>
  );
}

/* ================================================================ Laboratoire : contrôle qualité et automates */
export function LabQC() {
  const vals = [98, 101, 99, 103, 97, 100, 104, 102, 96, 99, 101, 108, 109, 100, 98];
  const m = 100, sd = 3;
  const out = vals.map((v, i) => ({ i, v, z: (v - m) / sd })).filter((x) => Math.abs(x.z) > 2);
  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
      <Panel title="Contrôle qualité interne — glucose, niveau normal (Levey-Jennings)"><Lines labels={vals.map((_, i) => `J${i + 1}`)} series={[{ name: "Contrôle", values: vals, color: "#1d4ed8" }, { name: "Moyenne", values: vals.map(() => m), color: "#16a34a" }, { name: "+2 écarts-types", values: vals.map(() => m + 2 * sd), color: "#d97706", dashed: true }, { name: "−2 écarts-types", values: vals.map(() => m - 2 * sd), color: "#d97706", dashed: true }]} /></Panel>
      <Panel title="Règles de Westgard">{out.length >= 2 ? <div className="rounded-xl border border-danger/30 bg-danger-soft p-3 text-sm text-danger"><b>Règle 2-2s violée (J12 et J13)</b><br />Deux contrôles consécutifs au-delà de +2 écarts-types : la série est bloquée, recalibrer l&apos;automate avant de rendre les résultats.</div> : <p className="text-sm text-ok">Aucune règle violée.</p>}<KV items={[["Évaluation externe (dernière)", "Conforme — 98 %"], ["Prochaine calibration", "18/11"]]} /></Panel>
    </div>
  );
}
export function LabAuto() {
  const { toast } = useDemo();
  const [a, setA] = useState([["Automate de biochimie", "Roche", "Connecté", "412", "Normal"], ["Automate d'hématologie", "Sysmex", "Connecté", "388", "Normal"], ["Automate d'immunologie", "Abbott", "Connecté", "96", "Réactif bas"], ["GeneXpert", "Cepheid", "Connecté", "18", "Normal"], ["Analyseur de gaz du sang", "Radiometer", "Déconnecté", "0", "Panne"]].map((r, i) => ({ id: String(i), n: r[0], m: r[1], c: r[2], t: r[3], s: r[4] })));
  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
      <Panel pad={false} title="Automates connectés" sub="Les résultats arrivent directement dans le logiciel, sans ressaisie"><Table rows={a} cols={[{ key: "n", label: "Automate", render: (x) => <b>{x.n}</b> }, { key: "m", label: "Marque" }, { key: "c", label: "Connexion", render: (x) => <Badge tone={x.c === "Connecté" ? "ok" : "danger"}>{x.c}</Badge> }, { key: "t", label: "Tests aujourd'hui", align: "right" }, { key: "s", label: "État", render: (x) => <Badge tone={x.s === "Normal" ? "ok" : x.s === "Panne" ? "danger" : "warn"}>{x.s}</Badge> }, { key: "a", label: "", render: (x) => x.s === "Panne" ? <Btn sm v="soft" onClick={() => { setA(a.map((y) => (y.id === x.id ? { ...y, c: "Connecté", s: "Normal" } : y))); toast("Intervention biomédicale terminée, automate reconnecté"); }}>Remettre en service</Btn> : null }]} /></Panel>
      <Panel title="Débit du laboratoire (tests par heure)"><Bars values={[22, 64, 118, 131, 102, 74, 58, 49, 41, 30]} labels={["7h", "8h", "9h", "10h", "11h", "12h", "13h", "14h", "15h", "16h"]} /></Panel>
    </div>
  );
}

/* ================================================================ Rendez-vous : semaine et statistiques */
export function RdvSemaine() {
  const [svc, setSvc] = useState("med");
  const docs = doctorsOf(svc as never).slice(0, 5);
  const D = ["Lun 16", "Mar 17", "Mer 18", "Jeu 19", "Ven 20"];
  const occ = (i: number, d: number) => [92, 75, 100, 60, 0, 85, 70, 95, 50, 80, 100, 65, 40, 90, 75, 55, 88, 100, 70, 30, 0, 60, 85, 95, 72][(i * 5 + d) % 25];
  return (
    <Panel title="Agendas de la semaine" sub="Taux de remplissage des créneaux par médecin" actions={<Select value={svc} onChange={(e) => setSvc(e.target.value)} className="w-auto">{SERVICES.filter((s) => doctorsOf(s.id).length).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>} pad={false}>
      <table className="w-full text-sm"><thead className="bg-bg/70 text-xs text-muted"><tr><th className="px-4 py-2 text-left">Médecin</th>{D.map((d) => <th key={d} className="px-2 py-2">{d}</th>)}</tr></thead><tbody className="divide-y divide-line">{docs.map((doc, i) => <tr key={doc.id}><td className="px-4 py-2"><b>{doc.name}</b></td>{D.map((d, k) => { const o = occ(i, k); return <td key={d} className="px-2 py-2 text-center">{o === 0 ? <span className="rounded bg-bg px-2 py-1 text-xs text-muted">absent</span> : <span className={cx("inline-block w-16 rounded px-2 py-1 text-xs font-bold", o >= 95 ? "bg-danger-soft text-danger" : o >= 75 ? "bg-warn-soft text-warn" : "bg-ok-soft text-ok")}>{o} %</span>}</td>; })}</tr>)}</tbody></table>
      <p className="border-t border-line px-4 py-2 text-xs text-muted">Quand un agenda est plein, le logiciel propose le premier créneau libre chez un autre médecin du service.</p>
    </Panel>
  );
}
export function RdvStats() {
  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <Panel title="Canal de prise de rendez-vous"><Donut parts={[{ label: "Guichet", value: 38 }, { label: "Téléphone", value: 24 }, { label: "En ligne", value: 21 }, { label: "WhatsApp", value: 12 }, { label: "USSD", value: 5 }]} center="38 %" sub="hors guichet : 62 %" /></Panel>
      <Panel title="Taux d'absence par service (%)"><HBars items={[{ label: "Psychiatrie", value: 21 }, { label: "Dermatologie", value: 17 }, { label: "Cardiologie", value: 11 }, { label: "Médecine interne", value: 9 }, { label: "Pédiatrie", value: 7 }]} unit=" %" /></Panel>
    </div>
  );
}

/* ================================================================ Identité : doublons et qualité */
export function IdDoublons() {
  const { patients, toast } = useDemo();
  const pairs = [[patients[4], patients[5], 92, "Même nom, même date de naissance, téléphone différent"], [patients[17], patients[18], 86, "Prénom proche (Mamadou / Mamadu), même téléphone"], [patients[30], patients[31], 74, "Même nom, années de naissance proches"]] as const;
  const [done, setDone] = useState<number[]>([]);
  return (
    <div className="flex flex-col gap-4">{pairs.map(([a, b, s, why], k) => <Panel key={k} title={`Doublon possible — similarité ${s} %`} sub={why} actions={done.includes(k) ? <Badge tone="ok">✓ traité</Badge> : undefined}>
      <div className="grid gap-3 md:grid-cols-2">{[a, b].map((p, j) => <div key={p.id} className="rounded-xl border border-line p-3 text-sm"><b>{j === 0 ? "Dossier A" : "Dossier B"} — {fullName(p)}</b><br /><span className="text-muted">{p.ipp} · né(e) le {p.birth.split("-").reverse().join("/")} · {p.phone} · {p.quartier}</span><br /><span className="text-xs">{j === 0 ? "12 passages" : "2 passages"} · {p.coverage}</span></div>)}</div>
      {!done.includes(k) && <div className="mt-3 flex gap-2"><Btn onClick={() => { setDone([...done, k]); toast("Dossiers fusionnés : tout l'historique est regroupé dans le dossier A, le B est archivé (fusion annulable)"); }}>Fusionner dans le dossier A</Btn><Btn v="ghost" onClick={() => { setDone([...done, k]); toast("Marqués comme deux personnes différentes"); }}>Ce sont deux personnes différentes</Btn></div>}
    </Panel>)}</div>
  );
}
export function IdQualite() {
  const { patients } = useDemo();
  const pct = (f: (p: (typeof patients)[number]) => boolean) => Math.round((patients.filter(f).length / patients.length) * 100);
  const items = [["Numéro national (NIN)", pct((p) => !!p.nin)], ["Téléphone", pct((p) => !!p.phone)], ["Adresse (quartier)", pct((p) => !!p.quartier)], ["Couverture renseignée", pct((p) => p.coverage !== "Sans couverture")], ["Groupe sanguin", pct((p) => !!p.blood)]] as const;
  return <Panel title="Complétude des identités"><ul className="flex flex-col gap-4">{items.map(([l, v]) => <li key={l}><div className="flex justify-between text-sm"><b>{l}</b><span>{v} %</span></div><Progress value={v} tone={v >= 90 ? "ok" : "warn"} /></li>)}</ul><p className="mt-3 text-xs text-muted">Chaque passage à l&apos;accueil invite à compléter les champs manquants, en priorité le NIN.</p></Panel>;
}
export const _d6 = [Kpi, Status, Input];
