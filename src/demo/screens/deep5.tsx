"use client";
import { useEffect, useState } from "react";
import { DRUGS, MONTHS, fullName } from "../data";
import { ModuleHead } from "../shell";
import { ago, fcfa, useDemo, type RxLine } from "../store";
import { Badge, Bars, Btn, Drawer, Field, HBars, Input, KV, Kpi, Modal, Panel, Progress, Select, Status, Table, Tabs, Textarea, cx } from "../ui";
import { PatientBanner, PatientPicker } from "./common";
import { RxEditor } from "./clinical";

/* ================================================================ Prescription */
const TEMPLATES: { name: string; ctx: string; lines: RxLine[] }[] = [
  { name: "Paludisme simple de l'adulte", ctx: "Protocole PNLP", lines: [{ drug: "ACT", dose: "4", freq: "matin et soir", days: 3, qty: 24 }, { drug: "PARA", dose: "2", freq: "3 fois par jour", days: 3, qty: 18 }] },
  { name: "Paludisme grave", ctx: "Protocole PNLP — hospitalisation", lines: [{ drug: "ARTI", dose: "2", freq: "matin et soir", days: 1, qty: 3 }, { drug: "SG5", dose: "1", freq: "3 fois par jour", days: 2, qty: 6 }] },
  { name: "Hypertension artérielle (début)", ctx: "Protocole MSAS", lines: [{ drug: "AML", dose: "1", freq: "le matin", days: 30, qty: 30 }] },
  { name: "Diabète de type 2 (début)", ctx: "Protocole MSAS", lines: [{ drug: "MET", dose: "1", freq: "matin et soir", days: 30, qty: 60 }] },
  { name: "Diarrhée de l'enfant", ctx: "PCIME", lines: [{ drug: "SRO", dose: "1", freq: "3 fois par jour", days: 4, qty: 12 }, { drug: "ZINC", dose: "1", freq: "le matin", days: 10, qty: 10 }] },
  { name: "Pré-éclampsie sévère", ctx: "SMNI", lines: [{ drug: "MGSO", dose: "1", freq: "3 fois par jour", days: 1, qty: 4 }] },
];
export function Prescription() {
  const { rx, patient, toast } = useDemo();
  const [tab, setTab] = useState("editeur");
  const [lines, setLines] = useState<RxLine[]>([{ drug: "HEP", dose: "1", freq: "matin et soir", days: 7, qty: 14 }, { drug: "MGSO", dose: "1", freq: "le matin", days: 2, qty: 2 }]);
  const [abx, setAbx] = useState([["Moussa SOW", "Réanimation", "Ceftriaxone 1 g", "J5", "Réévaluée à J2 : maintien (hémocultures positives)", "À jour"], ["Fatou NDIAYE", "Pédiatrie", "Ceftriaxone 1 g", "J9", "Durée supérieure à 7 jours sans réévaluation", "En retard"], ["Omar DIENG", "Réanimation", "Amoxicilline 500 mg", "J3", "Réévaluation à faire aujourd'hui (48-72 h)", "À vérifier"], ["Coumba BA", "Chirurgie", "Ceftriaxone 1 g", "J2", "Antibioprophylaxie prolongée au-delà de 24 h", "En retard"]].map((r, i) => ({ id: String(i), p: r[0], s: r[1], d: r[2], j: r[3], note: r[4], st: r[5] })));
  const [conc, setConc] = useState<Record<string, string>>({});
  const HOME = [["Amlodipine 5 mg", "1 le matin", "Amlodipine 5 mg — même dose"], ["Metformine 850 mg", "matin et soir", "Arrêtée (injection de produit iodé prévue)"], ["Aspirine 100 mg", "1 le midi", "Non reprise — à vérifier"], ["Tisane de kinkéliba", "chaque soir", "Information pour le médecin"]];
  return (
    <>
      <ModuleHead id="prescription" />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-5">
        <Kpi label="Prescriptions électroniques" value="100 %" tone="ok" />
        <Kpi label="Contre-indications évitées ce mois" value="38" tone="ok" />
        <Kpi label="Ordonnances types utilisées" value="61 %" hint="gain de temps et conformité" />
        <Kpi label="Antibiotiques à réévaluer" value={abx.filter((x) => x.st !== "À jour").length} tone="warn" />
        <Kpi label="Délai prescription → pharmacie" value="18 min" />
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "editeur", label: "Prescrire" }, { id: "types", label: "Ordonnances types", count: TEMPLATES.length }, { id: "abx", label: "Bon usage des antibiotiques", count: abx.filter((x) => x.st !== "À jour").length }, { id: "conciliation", label: "Conciliation à l'entrée" }, { id: "liste", label: "Ordonnances récentes", count: rx.length }]} />
      <div className="mt-5">
        {tab === "editeur" && <div className="grid gap-6 xl:grid-cols-[1fr_360px]"><Panel title="Ordonnance" sub="Allergies, interactions et stock vérifiés à chaque ligne"><RxEditor allergies={[]} lines={lines} setLines={setLines} /><div className="mt-4 flex gap-2"><Btn disabled={!lines.length} onClick={() => toast("Ordonnance signée électroniquement et transmise à la pharmacie ; copie au patient par SMS")}>Signer et transmettre</Btn><Btn v="ghost" onClick={() => setLines([])}>Vider</Btn></div></Panel><Panel title="Astuce de démonstration"><p className="text-sm">Ajoutez « Héparine » et « Aspirine »… ou chargez une ordonnance type : les alertes apparaissent en temps réel.</p></Panel></div>}
        {tab === "types" && <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{TEMPLATES.map((t) => <Panel key={t.name} title={t.name} sub={t.ctx} actions={<Btn sm v="soft" onClick={() => { setLines(t.lines); setTab("editeur"); toast(`Ordonnance type « ${t.name} » chargée : à adapter au patient`); }}>Utiliser</Btn>}><ul className="text-sm">{t.lines.map((l, i) => <li key={i} className="border-b border-line py-1 last:border-0"><b>{DRUGS.find((d) => d.code === l.drug)?.name}</b> — {l.dose}, {l.freq}, {l.days} j</li>)}</ul></Panel>)}</div>}
        {tab === "abx" && <Panel pad={false} title="Antibiotiques sous surveillance" sub="Réévaluation obligatoire à 48-72 heures ; durée de plus de 7 jours signalée"><Table rows={abx} cols={[{ key: "p", label: "Patient", render: (x) => <b>{x.p}</b> }, { key: "s", label: "Service" }, { key: "d", label: "Antibiotique" }, { key: "j", label: "Jour" }, { key: "note", label: "Situation" }, { key: "st", label: "", render: (x) => <Status s={x.st} /> }, { key: "a", label: "", render: (x) => x.st !== "À jour" ? <span className="flex gap-1"><Btn sm v="soft" onClick={() => { setAbx(abx.map((y) => (y.id === x.id ? { ...y, st: "À jour", note: "Réévalué : poursuite justifiée" } : y))); toast("Réévaluation tracée"); }}>Poursuivre</Btn><Btn sm v="ghost" onClick={() => { setAbx(abx.map((y) => (y.id === x.id ? { ...y, st: "À jour", note: "Arrêté après réévaluation" } : y))); toast("Antibiotique arrêté : pharmacie prévenue"); }}>Arrêter</Btn></span> : null }]} /></Panel>}
        {tab === "conciliation" && <Panel title="Conciliation médicamenteuse — Ibrahima KANE, entrée en médecine" sub="Comparer le traitement pris à domicile et l'ordonnance de l'hôpital, pour éviter les oublis et les doublons" pad={false}><table className="w-full text-sm"><thead className="bg-bg/70 text-[11px] uppercase text-muted"><tr><th className="px-4 py-2 text-left">À domicile</th><th className="px-4 py-2 text-left">Posologie</th><th className="px-4 py-2 text-left">À l&apos;hôpital</th><th className="px-4 py-2" /></tr></thead><tbody className="divide-y divide-line">{HOME.map(([m, d, h]) => <tr key={m}><td className="px-4 py-2 font-semibold">{m}</td><td className="px-4">{d}</td><td className={cx("px-4", h.includes("vérifier") && "font-semibold text-warn")}>{h}</td><td className="px-4 text-right">{conc[m] ? <Badge tone="ok">{conc[m]}</Badge> : <span className="flex justify-end gap-1"><Btn sm v="soft" onClick={() => setConc({ ...conc, [m]: "validé" })}>Valider</Btn><Btn sm v="ghost" onClick={() => { setConc({ ...conc, [m]: "corrigé" }); toast("Écart corrigé avec le médecin"); }}>Corriger</Btn></span>}</td></tr>)}</tbody></table></Panel>}
        {tab === "liste" && <Panel pad={false}><Table rows={rx} pageSize={10} cols={[{ key: "id", label: "N°" }, { key: "p", label: "Patient", render: (r) => { const x = patient(r.patientId); return x ? fullName(x) : ""; } }, { key: "n", label: "Médicaments", render: (r) => r.lines.map((l) => DRUGS.find((d) => d.code === l.drug)?.name.split(" ")[0]).join(", ") }, { key: "by", label: "Prescripteur" }, { key: "ago", label: "Quand", render: (r) => ago(r.ago) }, { key: "status", label: "Statut", render: (r) => <Status s={r.status} /> }]} /></Panel>}
      </div>
    </>
  );
}

/* ================================================================ Télémédecine */
type Req = { id: string; from: string; region: string; spec: string; patient: string; motif: string; resume: string; status: string; t: string; avis?: string };
export function Telemedecine() {
  const { toast } = useDemo();
  const [tab, setTab] = useState("avis");
  const [reqs, setReqs] = useState<Req[]>([
    { id: "TM-118", from: "Centre de santé de Kédougou", region: "Kédougou", spec: "Dermatologie", patient: "Garçon, 9 ans", motif: "Lésions cutanées étendues", resume: "Lésions en plaques depuis 3 semaines, prurit, pas de fièvre. 4 photos jointes.", status: "En attente", t: "il y a 25 min" },
    { id: "TM-117", from: "Hôpital régional de Matam", region: "Matam", spec: "Cardiologie", patient: "Femme, 62 ans", motif: "ECG anormal", resume: "Douleur thoracique atypique, ECG joint : sus-décalage en V2-V3 ?", status: "En attente", t: "il y a 1 h" },
    { id: "TM-116", from: "Poste de santé de Bakel", region: "Tambacounda", spec: "Pédiatrie", patient: "Nourrisson, 4 mois", motif: "Fièvre persistante", resume: "Fièvre depuis 5 jours malgré le traitement, TDR négatif.", status: "Répondu", t: "il y a 3 h", avis: "Rechercher une infection urinaire ; référer si signes de danger." },
    { id: "TM-115", from: "Centre de santé de Podor", region: "Saint-Louis", spec: "Gynécologie", patient: "Femme, 28 ans", motif: "Placenta bas inséré ?", resume: "Échographie à 30 SA, images jointes.", status: "Répondu", t: "hier", avis: "Placenta bas non recouvrant : contrôle à 34 SA, accouchement en maternité de référence." },
  ]);
  const [sel, setSel] = useState<string | null>(null);
  const [avis, setAvis] = useState("");
  const [call, setCall] = useState(false);
  const [sec, setSec] = useState(0);
  useEffect(() => { if (!call) return; const k = setInterval(() => setSec((x) => x + 1), 1000); return () => clearInterval(k); }, [call]);
  const r = reqs.find((x) => x.id === sel);
  const agenda = [["09:00", "Awa DIALLO", "Suivi du diabète", "Vidéo", "Terminée"], ["10:30", "Mamadou SARR", "Résultats de bilan", "Téléphone", "Terminée"], ["11:15", "Khadija NDOYE", "Suivi de grossesse", "Vidéo", "En cours"], ["14:00", "Cheikh BA", "Contrôle de tension", "Vidéo", "Programmée"], ["15:30", "Rokhaya FALL", "Résultats d'échographie", "Téléphone", "Programmée"]].map((x, i) => ({ id: String(i), h: x[0], p: x[1], m: x[2], c: x[3], st: x[4] }));
  return (
    <>
      <ModuleHead id="telemedecine" />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-5">
        <Kpi label="Téléconsultations ce mois" value="186" delta="+42 %" tone="ok" />
        <Kpi label="Demandes d'avis en attente" value={reqs.filter((x) => x.status === "En attente").length} tone="warn" />
        <Kpi label="Délai de réponse moyen" value="1 h 50" />
        <Kpi label="Évacuations évitées" value="47" hint="estimation du trimestre" tone="ok" />
        <Kpi label="Structures connectées" value="38" />
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "avis", label: "Avis spécialisés", count: reqs.filter((x) => x.status === "En attente").length }, { id: "consult", label: "Téléconsultations du jour" }, { id: "reseau", label: "Réseau régional" }]} />
      <div className="mt-5">
        {tab === "avis" && <Panel pad={false}><Table rows={reqs} onRow={(x) => { setSel(x.id); setAvis(x.avis ?? ""); }} cols={[{ key: "id", label: "N°", render: (x) => <b>{x.id}</b> }, { key: "from", label: "Demandeur" }, { key: "spec", label: "Spécialité" }, { key: "patient", label: "Patient" }, { key: "motif", label: "Motif" }, { key: "t", label: "Reçue" }, { key: "status", label: "Statut", render: (x) => <Status s={x.status} /> }]} /></Panel>}
        {tab === "consult" && <div className="grid gap-6 xl:grid-cols-[1fr_440px]">
          <Panel title="Agenda des téléconsultations" pad={false}><Table rows={agenda} cols={[{ key: "h", label: "Heure", render: (x) => <b>{x.h}</b> }, { key: "p", label: "Patient" }, { key: "m", label: "Motif" }, { key: "c", label: "Canal", render: (x) => <Badge tone="info">{x.c}</Badge> }, { key: "st", label: "Statut", render: (x) => <Status s={x.st} /> }]} /></Panel>
          <div className="overflow-hidden rounded-2xl bg-[#111] text-white shadow-lg">
            <div className="relative grid aspect-video place-items-center bg-gradient-to-br from-[#1f3a33] to-[#0d1b17]">{call ? <><div className="text-center"><div className="mx-auto mb-2 grid h-20 w-20 place-items-center rounded-full bg-white/10 text-2xl">KN</div><div className="font-semibold">Khadija NDOYE</div><div className="font-mono text-xs text-white/70">{String(Math.floor(sec / 60)).padStart(2, "0")}:{String(sec % 60).padStart(2, "0")} · connexion 3G adaptée</div></div><div className="absolute bottom-3 right-3 h-20 w-28 rounded-lg bg-white/10 text-center text-[10px] leading-[80px]">Vous</div></> : <div className="text-sm text-white/60">Aucun appel en cours</div>}</div>
            <div className="flex flex-wrap justify-center gap-2 p-4">{call ? <><Btn v="secondary" onClick={() => toast("Ordonnance électronique envoyée par SMS ; la patiente la présente à la pharmacie")}>Ordonnance</Btn><Btn v="secondary" onClick={() => toast("Compte rendu ajouté au dossier")}>Compte rendu</Btn><Btn v="danger" onClick={() => { setCall(false); toast(`Téléconsultation terminée (${Math.floor(sec / 60)} min) : acte facturé`); }}>Raccrocher</Btn></> : <Btn onClick={() => { setSec(0); setCall(true); }}>Rejoindre la consultation de 11:15</Btn>}</div>
          </div>
        </div>}
        {tab === "reseau" && <div className="grid gap-6 xl:grid-cols-2"><Panel title="Demandes d'avis par région (trimestre)"><HBars items={[{ label: "Tambacounda", value: 64 }, { label: "Kédougou", value: 51 }, { label: "Matam", value: 47 }, { label: "Kolda", value: 39 }, { label: "Sédhiou", value: 28 }, { label: "Saint-Louis", value: 22 }]} /></Panel><Panel title="Spécialités les plus demandées"><HBars items={[{ label: "Cardiologie", value: 58 }, { label: "Dermatologie", value: 44 }, { label: "Pédiatrie", value: 41 }, { label: "Radiologie", value: 39 }, { label: "Gynécologie", value: 33 }]} /></Panel></div>}
      </div>
      <Drawer wide open={!!r} onClose={() => setSel(null)} title={r ? `${r.id} — ${r.motif}` : ""} footer={r && r.status === "En attente" ? <Btn disabled={!avis} onClick={() => { setReqs(reqs.map((x) => (x.id === r.id ? { ...x, status: "Répondu", avis } : x))); toast("Avis envoyé à la structure demandeuse et versé au dossier du patient"); setSel(null); }}>Envoyer l&apos;avis</Btn> : undefined}>
        {r && <><KV items={[["Demandeur", r.from], ["Spécialité", r.spec], ["Patient", r.patient], ["Résumé clinique", r.resume]]} />
          <div className="mt-4 grid grid-cols-4 gap-2">{[1, 2, 3, 4].map((k) => <div key={k} className="grid aspect-square place-items-center rounded-lg bg-gradient-to-br from-[#d8b49a] to-[#a97c5d] text-xs text-white/80">Photo {k}</div>)}</div>
          <div className="mt-4"><Field label="Avis du spécialiste"><Textarea value={avis} onChange={(e) => setAvis(e.target.value)} placeholder="Diagnostic évoqué, conduite à tenir, critères de référence…" /></Field></div>
          {r.status === "En attente" && <div className="mt-2 flex gap-2"><Btn sm v="ghost" onClick={() => setAvis("Aspect évocateur d'une dermatose fongique étendue. Traitement antifongique local et oral, contrôle à 15 jours. Référer si pas d'amélioration.")}>Exemple d&apos;avis</Btn><Btn sm v="ghost" onClick={() => toast("Visioconférence proposée au médecin demandeur")}>Proposer une visio</Btn></div>}</>}
      </Drawer>
    </>
  );
}

/* ================================================================ Référence et contre-référence */
type Ref = { id: string; patient: string; age: string; from: string; niveau: string; to: string; motif: string; urgence: string; status: string; t: string; transport: string };
const FLOW = ["Reçue", "Acceptée", "En transfert", "Arrivée", "Contre-référence envoyée"];
export function Reference() {
  const { toast } = useDemo();
  const [tab, setTab] = useState("recues");
  const [refs, setRefs] = useState<Ref[]>([
    { id: "REF-312", patient: "Mariama SY", age: "24 ans", from: "Poste de santé de Yeumbeul", niveau: "Poste de santé", to: "Maternité", motif: "Pré-éclampsie sévère à 34 SA", urgence: "Vitale", status: "Reçue", t: "il y a 8 min", transport: "À organiser" },
    { id: "REF-311", patient: "Babacar GUEYE", age: "67 ans", from: "Centre de santé de Thiaroye", niveau: "Centre de santé", to: "Cardiologie", motif: "Insuffisance cardiaque décompensée", urgence: "Urgente", status: "Acceptée", t: "il y a 40 min", transport: "Ambulance AMB-03" },
    { id: "REF-310", patient: "Awa CISSÉ", age: "3 ans", from: "Centre de santé de Rufisque", niveau: "Centre de santé", to: "Pédiatrie", motif: "Paludisme grave", urgence: "Vitale", status: "En transfert", t: "il y a 1 h", transport: "Ambulance du district" },
    { id: "REF-309", patient: "Ousmane DIOP", age: "54 ans", from: "Hôpital de Pikine", niveau: "Hôpital", to: "Néphrologie", motif: "Mise en dialyse", urgence: "Urgente", status: "Arrivée", t: "hier", transport: "Véhicule de la famille" },
    { id: "REF-305", patient: "Fatou BÂ", age: "45 ans", from: "Centre de santé de Grand Yoff", niveau: "Centre de santé", to: "Endocrinologie", motif: "Diabète déséquilibré", urgence: "Normale", status: "Contre-référence envoyée", t: "il y a 6 j", transport: "—" },
  ]);
  const [sel, setSel] = useState<string | null>(null);
  const r = refs.find((x) => x.id === sel);
  const next = (x: Ref) => FLOW[FLOW.indexOf(x.status) + 1];
  const STRUCT = [["Postes de santé", "1 400+", "Premier contact, soins de base, accouchements simples"], ["Centres de santé", "100+", "Chirurgie de district, césariennes, laboratoire"], ["Hôpitaux régionaux", "14 régions", "Spécialités, imagerie, réanimation"], ["Hôpitaux nationaux et CHU", "Dakar et régions", "Soins de recours, enseignement"]];
  return (
    <>
      <ModuleHead id="reference" />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-5">
        <Kpi label="Références reçues ce mois" value={148 + refs.length} />
        <Kpi label="À accepter" value={refs.filter((x) => x.status === "Reçue").length} tone="danger" />
        <Kpi label="Délai d'acceptation" value="22 min" />
        <Kpi label="Contre-références renvoyées" value="81 %" delta="+44 points" tone="ok" />
        <Kpi label="Références non justifiées" value="9 %" hint="formation des structures envoyeuses" />
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "recues", label: "Références reçues", count: refs.length }, { id: "pyramide", label: "Pyramide sanitaire" }, { id: "stats", label: "Analyse" }]} />
      <div className="mt-5">
        {tab === "recues" && <Panel pad={false}><Table rows={refs} onRow={(x) => setSel(x.id)} cols={[{ key: "id", label: "N°", render: (x) => <b>{x.id}</b> }, { key: "patient", label: "Patient", render: (x) => <span>{x.patient}<br /><span className="text-xs text-muted">{x.age}</span></span> }, { key: "from", label: "Provenance" }, { key: "to", label: "Service" }, { key: "motif", label: "Motif" }, { key: "urgence", label: "Urgence", render: (x) => <Badge tone={x.urgence === "Vitale" ? "danger" : x.urgence === "Urgente" ? "warn" : "neutral"}>{x.urgence}</Badge> }, { key: "status", label: "Étape", render: (x) => <div className="flex gap-0.5">{FLOW.map((s, k) => <span key={s} title={s} className={cx("h-2 w-5 rounded-full", FLOW.indexOf(x.status) >= k ? "bg-primary" : "bg-line")} />)}</div> }, { key: "a", label: "", render: (x) => next(x) ? <Btn sm v="soft" onClick={(e) => { e.stopPropagation(); setRefs(refs.map((y) => (y.id === x.id ? { ...y, status: next(x)!, transport: next(x) === "Acceptée" && y.transport === "À organiser" ? "Ambulance AMB-04" : y.transport } : y))); toast(next(x) === "Acceptée" ? "Référence acceptée : lit réservé, ambulance engagée, structure prévenue" : next(x) === "Contre-référence envoyée" ? "Contre-référence envoyée : la structure reçoit le résumé et la conduite à tenir" : `${x.id} : ${next(x)}`); }}>→ {next(x)}</Btn> : <Badge tone="ok">terminé</Badge> }]} /></Panel>}
        {tab === "pyramide" && <div className="flex flex-col items-center gap-2">{STRUCT.slice().reverse().map(([n, c, d], k) => <div key={n} className="rounded-xl bg-primary px-5 py-3 text-center text-white shadow" style={{ width: `${40 + k * 18}%`, opacity: 0.75 + k * 0.08 }}><b>{n}</b> · {c}<div className="text-xs text-white/80">{d}</div></div>)}<p className="mt-3 max-w-2xl text-center text-sm text-muted">La référence monte vers le niveau supérieur avec le dossier du patient ; la contre-référence redescend avec le résumé et la conduite à tenir. Les deux sont tracées.</p></div>}
        {tab === "stats" && <div className="grid gap-6 xl:grid-cols-2"><Panel title="Motifs de référence (trimestre)"><HBars items={[{ label: "Complications de la grossesse", value: 92 }, { label: "Paludisme grave", value: 61 }, { label: "Urgences chirurgicales", value: 48 }, { label: "Insuffisance cardiaque ou rénale", value: 37 }, { label: "Traumatismes", value: 33 }]} /></Panel><Panel title="Références reçues par mois"><Bars values={[118, 124, 131, 128, 140, 136, 142, 151, 146, 149, 152, 153]} labels={MONTHS} highlightLast /></Panel></div>}
      </div>
      <Drawer open={!!r} onClose={() => setSel(null)} title={r ? `${r.id} — ${r.patient}` : ""}>
        {r && <><KV items={[["Patient", `${r.patient}, ${r.age}`], ["Provenance", `${r.from} (${r.niveau})`], ["Service d'accueil", r.to], ["Motif", r.motif], ["Urgence", r.urgence], ["Transport", r.transport], ["Reçue", r.t]]} />
          <div className="mt-5 flex flex-wrap items-center gap-1 text-xs">{FLOW.map((s, i) => <span key={s} className="flex items-center gap-1"><span className={cx("rounded-full px-2.5 py-1 font-semibold", FLOW.indexOf(r.status) >= i ? "bg-primary text-white" : "bg-bg text-muted")}>{s}</span>{i < FLOW.length - 1 && <span className="text-muted">→</span>}</span>)}</div>
          <div className="mt-5 rounded-xl bg-bg p-3 text-sm"><b>Fiche de référence reçue :</b> constantes, traitements déjà donnés et résultats sont visibles dans le dossier avant l&apos;arrivée du patient.</div></>}
      </Drawer>
    </>
  );
}

/* ================================================================ Portail patient */
const USSD: Record<string, { text: string; opts?: Record<string, string> }> = {
  menu: { text: "Gravity Santé\n1. Mes rendez-vous\n2. Mes résultats\n3. Payer une facture\n4. Pharmacie de garde\n0. Quitter", opts: { "1": "rdv", "2": "res", "3": "pay", "4": "garde" } },
  rdv: { text: "Prochain rendez-vous :\nMar 18/11 09:20\nMédecine interne\n1. Confirmer\n2. Annuler\n0. Retour", opts: { "1": "ok", "2": "annule", "0": "menu" } },
  res: { text: "Bilan du 03/11 :\nRésultats disponibles.\nVotre médecin vous\nrappellera si besoin.\n0. Retour", opts: { "0": "menu" } },
  pay: { text: "Facture 10482\nReste : 2 400 FCFA\n1. Payer par Wave\n2. Payer par Orange Money\n0. Retour", opts: { "1": "paye", "2": "paye", "0": "menu" } },
  garde: { text: "Pharmacie de garde :\nPharmacie de la Médina\nAv. Blaise Diagne\n0. Retour", opts: { "0": "menu" } },
  ok: { text: "Rendez-vous confirmé.\nRappel SMS la veille.\n0. Menu", opts: { "0": "menu" } },
  annule: { text: "Rendez-vous annulé.\nLe créneau est libéré.\n0. Menu", opts: { "0": "menu" } },
  paye: { text: "Validez le paiement\nsur votre téléphone.\nReçu envoyé par SMS.\n0. Menu", opts: { "0": "menu" } },
};
export function Portail() {
  const { patient, toast } = useDemo();
  const p = patient("p1")!;
  const [tab, setTab] = useState("app");
  const [screen, setScreen] = useState("accueil");
  const [ussd, setUssd] = useState("menu");
  const [key, setKey] = useState("");
  const [msgs, setMsgs] = useState([{ from: "Patient", t: "Bonjour docteur, la fièvre est revenue cette nuit.", h: "07:12" }, { from: "Dr Cheikh Fall", t: "Bonjour. Prenez votre température et venez à 10 h, je vous verrai entre deux consultations.", h: "07:40" }]);
  const [m, setM] = useState("");
  return (
    <>
      <ModuleHead id="portail" actions={<a href="/portail-patient" target="_blank" rel="noreferrer" className="rounded-lg bg-primary px-3.5 py-2 text-sm font-semibold text-white">Ouvrir le portail patient web ↗</a>} />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-5">
        <Kpi label="Comptes patients actifs" value="41 200" delta="+3 100 ce mois" tone="ok" />
        <Kpi label="Rendez-vous pris en ligne" value="38 %" />
        <Kpi label="Paiements via le portail" value="22 %" />
        <Kpi label="Utilisateurs USSD (téléphones simples)" value="9 800" />
        <Kpi label="Absences aux rendez-vous" value="−9 pts" tone="ok" />
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "app", label: "Application mobile" }, { id: "ussd", label: "USSD #222# (téléphone simple)" }, { id: "messagerie", label: "Messagerie sécurisée" }, { id: "usage", label: "Utilisation" }]} />
      <div className="mt-5">
        {tab === "app" && <div className="grid items-start gap-8 lg:grid-cols-[360px_1fr]">
          <div className="mx-auto w-[340px] rounded-[42px] border-[10px] border-[#17201c] bg-[#17201c] shadow-2xl"><div className="overflow-hidden rounded-[32px] bg-bg">
            <div className="bg-primary px-5 pb-6 pt-8 text-white"><div className="text-xs opacity-80">Bonjour · Na nga def</div><div className="text-xl font-bold">{p.firstName} {p.lastName}</div><div className="mt-1 text-xs opacity-80">{p.payer} · {p.coverageRate} %</div></div>
            <div className="min-h-[430px] p-4">
              {screen === "accueil" && <div className="grid grid-cols-2 gap-3">{[["rdv", "📅", "Prendre rendez-vous"], ["resultats", "🧪", "Mes résultats"], ["ordonnances", "💊", "Mes ordonnances"], ["payer", "💳", "Payer une facture"], ["carnet", "💉", "Vaccinations"], ["partage", "🔒", "Qui voit mon dossier"]].map(([k, i, l]) => <button key={k} onClick={() => setScreen(k)} className="rounded-2xl bg-surface p-4 text-left shadow-sm"><div className="text-2xl">{i}</div><div className="mt-2 text-sm font-semibold">{l}</div></button>)}<div className="col-span-2 rounded-2xl bg-info-soft p-3 text-xs text-info">Rappel : rendez-vous de suivi le 18/11 à 09:20.</div></div>}
              {screen !== "accueil" && <button onClick={() => setScreen("accueil")} className="mb-3 text-sm font-semibold text-primary">← Retour</button>}
              {screen === "rdv" && <div className="flex flex-col gap-2">{["Médecine interne — mar. 18/11 09:20", "Pédiatrie — mer. 19/11 10:00", "Cardiologie — jeu. 20/11 15:40"].map((c) => <button key={c} onClick={() => { toast("Rendez-vous confirmé, rappel SMS la veille"); setScreen("accueil"); }} className="rounded-xl bg-surface p-3 text-left text-sm shadow-sm">{c}</button>)}</div>}
              {screen === "resultats" && <div className="rounded-xl bg-surface p-3 text-sm shadow-sm"><b>Bilan sanguin du 03/11</b><p className="mt-2">Résultats disponibles. Commentaire du médecin : « Hémoglobine stable, poursuivre le traitement. »</p></div>}
              {screen === "ordonnances" && <div className="rounded-xl bg-surface p-3 text-sm shadow-sm"><b>Ordonnance du 03/11</b><ul className="mt-2 list-disc pl-5"><li>Paracétamol 500 mg si douleur</li></ul><div className="mt-3 rounded-lg bg-bg p-2 text-center font-mono text-xs">Code pharmacie : 4821-77</div></div>}
              {screen === "payer" && <div className="rounded-xl bg-surface p-3 text-sm shadow-sm"><b>Facture n° 10482</b><br />Reste à payer : <b>{fcfa(2400)}</b><div className="mt-3 grid grid-cols-2 gap-2"><Btn sm onClick={() => { toast("Paiement Wave reçu"); setScreen("accueil"); }}>Wave</Btn><Btn sm v="secondary" onClick={() => { toast("Paiement Orange Money reçu"); setScreen("accueil"); }}>Orange Money</Btn></div></div>}
              {screen === "carnet" && <ul className="flex flex-col gap-2 text-sm">{["BCG ✓", "Pentavalent ✓", "Rougeole-Rubéole ✓", "Fièvre jaune ✓", "Méningite A ✓"].map((v) => <li key={v} className="rounded-xl bg-surface p-2.5 shadow-sm">{v}</li>)}</ul>}
              {screen === "partage" && <div className="flex flex-col gap-2 text-sm"><div className="rounded-xl bg-surface p-3 shadow-sm">Dr Cheikh Fall a ouvert votre dossier aujourd&apos;hui à 10:24.</div><label className="flex items-center justify-between rounded-xl bg-surface p-3 shadow-sm">Partage avec les autres hôpitaux <input type="checkbox" defaultChecked /></label></div>}
            </div></div></div>
          <Panel title="Pour le patient"><ul className="grid gap-3 text-sm sm:grid-cols-2">{["Application mobile, site web et USSD pour les téléphones simples", "Français, wolof, pulaar et sérère", "Rendez-vous, résultats, ordonnances, paiement mobile", "Messagerie avec l'équipe soignante", "Contrôle de qui consulte son dossier", "Carnet de vaccination de la famille"].map((t) => <li key={t} className="rounded-xl bg-bg p-3">✓ {t}</li>)}</ul></Panel>
        </div>}
        {tab === "ussd" && <div className="grid items-start gap-8 lg:grid-cols-[300px_1fr]">
          <div className="mx-auto w-[280px] rounded-[28px] bg-[#2b2b2b] p-4 shadow-2xl"><div className="rounded-lg bg-[#b7c9a3] p-3 font-mono text-[13px] leading-snug text-[#1d2a12]"><pre className="min-h-[150px] whitespace-pre-wrap font-mono">{USSD[ussd].text}</pre><div className="mt-2 border-t border-[#1d2a12]/30 pt-1">&gt; {key}</div></div>
            <div className="mt-4 grid grid-cols-3 gap-2">{["1", "2", "3", "4", "5", "6", "7", "8", "9", "*", "0", "#"].map((k) => <button key={k} onClick={() => setKey(k)} className="rounded-lg bg-[#444] py-2 font-bold text-white">{k}</button>)}</div>
            <div className="mt-2 grid grid-cols-2 gap-2"><button onClick={() => { setUssd("menu"); setKey(""); }} className="rounded-lg bg-danger py-2 text-sm text-white">Annuler</button><button onClick={() => { const n = USSD[ussd].opts?.[key]; if (n) setUssd(n); setKey(""); }} className="rounded-lg bg-ok py-2 text-sm text-white">Envoyer</button></div></div>
          <Panel title="Pourquoi l'USSD"><p className="text-sm">Une grande partie des patients n&apos;ont pas de smartphone. En composant <b>#222#</b> depuis n&apos;importe quel téléphone, sans Internet, ils confirment un rendez-vous, savent si leurs résultats sont prêts et paient par Wave ou Orange Money.</p><p className="mt-3 text-xs text-muted">Essayez : tapez 1 puis Envoyer, puis 1 et Envoyer pour confirmer le rendez-vous.</p></Panel>
        </div>}
        {tab === "messagerie" && <div className="grid gap-6 xl:grid-cols-[1fr_340px]"><Panel title={`Conversation — ${fullName(p)} et Dr Cheikh Fall`}><div className="flex flex-col gap-2">{msgs.map((x, i) => <div key={i} className={cx("max-w-[75%] rounded-2xl px-4 py-2 text-sm", x.from === "Patient" ? "self-start bg-bg" : "self-end bg-primary text-white")}><div className="text-[10px] opacity-70">{x.from} · {x.h}</div>{x.t}</div>)}</div><div className="mt-4 flex gap-2"><Input value={m} onChange={(e) => setM(e.target.value)} placeholder="Répondre au patient…" /><Btn disabled={!m} onClick={() => { setMsgs([...msgs, { from: "Dr Cheikh Fall", t: m, h: "maintenant" }]); setM(""); }}>Envoyer</Btn></div></Panel><Panel title="Règles"><ul className="flex flex-col gap-2 text-sm"><li className="rounded-xl bg-bg px-3 py-2">Messages chiffrés, versés au dossier</li><li className="rounded-xl bg-bg px-3 py-2">Réponse sous 24 h ouvrées</li><li className="rounded-xl bg-warn-soft px-3 py-2 text-warn">Urgence : le patient est invité à appeler le 1515</li></ul></Panel></div>}
        {tab === "usage" && <div className="grid gap-6 xl:grid-cols-2"><Panel title="Comptes actifs (milliers)"><Bars values={[12, 14, 17, 19, 22, 25, 27, 30, 33, 35, 38, 41]} labels={MONTHS} highlightLast /></Panel><Panel title="Fonctions les plus utilisées"><HBars items={[{ label: "Rendez-vous", value: 46 }, { label: "Résultats", value: 27 }, { label: "Paiement", value: 14 }, { label: "Messagerie", value: 8 }, { label: "Vaccinations", value: 5 }]} unit=" %" max={100} /></Panel></div>}
      </div>
    </>
  );
}
export const _d5 = [Modal, Progress, Select, PatientBanner, PatientPicker];
