"use client";
import Link from "next/link";
import { useState } from "react";
import { DRUGS, MONTHS, SERVICES, fullName, type ServiceId } from "../data";
import { ModuleHead } from "../shell";
import { ROLES, ago, fcfa, useDemo } from "../store";
import { Badge, Bars, Btn, Drawer, Field, HBars, Input, KV, Kpi, Modal, Panel, Progress, Select, Status, Table, Tabs, Textarea, cx } from "../ui";
import { PatientBanner, PatientPicker } from "./common";
import { printDoc } from "./finance";

/* ================================================================ Hospitalisation : mouvements et sortie */
export function HospMouvements({ svc }: { svc: ServiceId }) {
  const { beds, patient, discharge, toast } = useDemo();
  const list = beds.filter((b) => b.service === svc && b.status === "Occupé" && b.patientId);
  const entrees = list.filter((b) => (b.days ?? 0) <= 1);
  const sorties = list.filter((b) => b.dischargeToday);
  const transferts = list.slice(2, 4);
  const Row = ({ title, items, tone, action }: { title: string; items: typeof list; tone: "ok" | "info" | "warn"; action?: (b: (typeof list)[number]) => React.ReactNode }) => (
    <Panel title={title} sub={`${items.length} patient(s)`} pad={false}>
      <ul className="divide-y divide-line">{items.map((b) => { const p = patient(b.patientId!)!; return <li key={b.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm"><span><b>{fullName(p)}</b><br /><span className="text-xs text-muted">Lit {b.number} · J{b.days} · {p.payer}</span></span><span className="flex items-center gap-2"><Badge tone={tone}>{title.split(" ")[0]}</Badge>{action?.(b)}</span></li>; })}{items.length === 0 && <li className="px-4 py-4 text-sm text-muted">Aucun.</li>}</ul>
    </Panel>
  );
  return (
    <>
      <div className="mb-5 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi label="Patients présents" value={list.length} />
        <Kpi label="Entrées (24 h)" value={entrees.length} />
        <Kpi label="Sorties prévues aujourd'hui" value={sorties.length} tone="ok" />
        <Kpi label="Durée moyenne de séjour" value={`${(list.reduce((a, b) => a + (b.days ?? 0), 0) / Math.max(1, list.length)).toFixed(1).replace(".", ",")} j`} />
      </div>
      <div className="grid gap-5 xl:grid-cols-3">
        <Row title="Entrées des dernières 24 h" items={entrees} tone="info" />
        <Row title="Sorties prévues" items={sorties} tone="ok" action={(b) => <Btn sm onClick={() => { discharge(b.id); toast("Sortie validée : lit en nettoyage, compte rendu envoyé au DPI national"); }}>Valider</Btn>} />
        <Row title="Transferts demandés" items={transferts} tone="warn" action={() => <Btn sm v="soft" onClick={() => toast("Transfert accepté par le service d'accueil, brancardier prévenu")}>Accepter</Btn>} />
      </div>
    </>
  );
}
export function HospSortie({ svc }: { svc: ServiceId }) {
  const { beds, patient, visits, rx, discharge, toast } = useDemo();
  const list = beds.filter((b) => b.service === svc && b.status === "Occupé" && b.patientId);
  const [bid, setBid] = useState(list[0]?.id ?? "");
  const [rdv, setRdv] = useState("Consultation de contrôle dans 15 jours");
  const [consignes, setConsignes] = useState("Repos, bonne hydratation. Revenir en urgence en cas de fièvre, de douleur thoracique ou d'essoufflement.");
  const [done, setDone] = useState(false);
  const b = list.find((x) => x.id === bid) ?? list[0];
  const p = b ? patient(b.patientId!) : undefined;
  if (!b || !p) return <Panel title="Aucun patient hospitalisé dans ce service"><p className="text-sm text-muted">Choisissez un autre service.</p></Panel>;
  const v = visits.find((x) => x.patientId === p.id && x.diagnosis);
  const meds = rx.filter((r) => r.patientId === p.id).flatMap((r) => r.lines);
  return (
    <div className="grid gap-6 xl:grid-cols-[360px_1fr]">
      <Panel title="Patient à faire sortir"><Select value={b.id} onChange={(e) => { setBid(e.target.value); setDone(false); }}>{list.map((x) => { const y = patient(x.patientId!)!; return <option key={x.id} value={x.id}>Lit {x.number} — {fullName(y)}</option>; })}</Select>
        <div className="mt-3"><PatientBanner p={p} compact /></div>
        <div className="mt-4 grid gap-3"><Field label="Rendez-vous de suivi"><Select value={rdv} onChange={(e) => setRdv(e.target.value)}><option>Consultation de contrôle dans 15 jours</option><option>Consultation de contrôle dans 1 mois</option><option>Suivi au centre de santé de proximité (contre-référence)</option></Select></Field><Field label="Consignes au patient"><Textarea value={consignes} onChange={(e) => setConsignes(e.target.value)} /></Field></div>
      </Panel>
      <div className="flex flex-col gap-4">
        <div className="demo-doc rounded-xl border border-line bg-white p-6 text-sm">
          <div className="flex justify-between border-b-2 border-primary pb-3"><div><b className="text-lg text-primary">Compte rendu d&apos;hospitalisation</b><br /><span className="text-xs text-muted">Centre hospitalier de démonstration · {SERVICES.find((s) => s.id === svc)?.name}</span></div><div className="text-right text-xs">Séjour de {b.days} jour(s)<br />Sortie le 15/11/2026</div></div>
          <div className="mt-3"><b>{fullName(p)}</b> · {p.age} ans · IPP {p.ipp}</div>
          <div className="mt-3"><b>Motif et diagnostic :</b> {v?.diagnosis ?? "Prise en charge médicale"}{v?.icd ? ` (CIM-11 ${v.icd})` : ""}</div>
          <div className="mt-2"><b>Antécédents :</b> {p.conditions.join(", ") || "aucun"} · <b>Allergies :</b> {p.allergies.join(", ") || "aucune"}</div>
          <div className="mt-2"><b>Traitement de sortie :</b>{meds.length ? <ul className="ml-5 list-disc">{meds.slice(0, 4).map((l, i) => <li key={i}>{DRUGS.find((d) => d.code === l.drug)?.name} — {l.dose}, {l.freq}, {l.days} jours</li>)}</ul> : " aucun"}</div>
          <div className="mt-2"><b>Suivi :</b> {rdv}</div>
          <div className="mt-2"><b>Consignes :</b> {consignes}</div>
          <div className="mt-4 text-xs text-muted">Rédigé automatiquement à partir du dossier, relu et signé par le médecin du service.</div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Btn v="secondary" onClick={printDoc}>🖨 Imprimer</Btn>
          {!done ? <Btn onClick={() => { discharge(b.id); setDone(true); toast("Sortie validée : compte rendu envoyé au DPI national et au médecin traitant, rappel SMS du rendez-vous programmé"); }}>Signer et valider la sortie</Btn> : <span className="self-center font-semibold text-ok">✓ Sortie validée</span>}
          <Link href="/demo/facturation?tab=sejours" className="rounded-lg border border-line px-3.5 py-2 text-sm font-semibold">Facture de sortie →</Link>
        </div>
      </div>
    </div>
  );
}

/* ================================================================ File d'attente : borne et statistiques */
const SVC_Q = [["Accueil et admissions", "A", 6], ["Caisse", "C", 3], ["Consultation de médecine", "M", 9], ["Prélèvements", "P", 4], ["Pédiatrie", "E", 7], ["Pharmacie", "F", 2]] as const;
export function Borne() {
  const { toast } = useDemo();
  const [ticket, setTicket] = useState<null | { s: string; n: string; before: number }>(null);
  const [num, setNum] = useState(48);
  const [tel, setTel] = useState("");
  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
      <div className="rounded-3xl bg-[#0a3f33] p-6 text-white shadow-lg">
        <div className="text-center"><div className="text-sm uppercase tracking-widest text-white/60">Bienvenue · Dalal ak jàmm</div><div className="mt-1 text-2xl font-black">Choisissez votre service</div></div>
        <div className="mt-6 grid gap-3 sm:grid-cols-2">{SVC_Q.map(([s, l, w]) => <button key={s} onClick={() => { setNum(num + 1); setTicket({ s, n: `${l}${String(num + 1).padStart(3, "0")}`, before: w }); }} className="rounded-2xl bg-white/10 p-5 text-left transition hover:bg-white/20"><div className="text-lg font-bold">{s}</div><div className="text-sm text-white/70">{w} personne(s) avant vous · environ {w * 6} min</div></button>)}</div>
      </div>
      <Panel title="Ticket">
        {ticket ? <><div className="demo-doc mx-auto max-w-xs rounded-xl border border-dashed border-line bg-white p-5 text-center font-mono"><div className="text-xs">CENTRE HOSPITALIER DE DÉMONSTRATION</div><div className="my-2 text-5xl font-black">{ticket.n}</div><div className="text-sm">{ticket.s}</div><div className="mt-2 text-xs">{ticket.before} personne(s) avant vous<br />Attente estimée : {ticket.before * 6} min</div></div>
          <div className="mt-4"><Field label="Être prévenu par SMS quand mon tour approche"><div className="flex gap-2"><Input value={tel} onChange={(e) => setTel(e.target.value)} placeholder="77 000 00 00" /><Btn disabled={!tel} onClick={() => toast(`Le patient sera prévenu au ${tel} quand il restera 2 personnes`)}>OK</Btn></div></Field></div></>
          : <p className="text-sm text-muted">Touchez un service sur la borne pour imprimer un ticket.</p>}
      </Panel>
    </div>
  );
}
export function AttenteStats() {
  const H = ["7h", "8h", "9h", "10h", "11h", "12h", "13h", "14h", "15h", "16h", "17h"];
  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <Panel title="Attente moyenne à l'accueil selon l'heure (minutes)"><Bars values={[8, 26, 34, 29, 21, 14, 10, 17, 15, 9, 6]} labels={H} /></Panel>
      <Panel title="Par point d'accueil (aujourd'hui)" pad={false}><Table rows={[["Accueil et admissions", "14 min", "182"], ["Caisse", "6 min", "240"], ["Consultation de médecine", "41 min", "96"], ["Prélèvements", "12 min", "131"], ["Pédiatrie", "33 min", "74"], ["Pharmacie", "9 min", "158"]].map((r, i) => ({ id: String(i), s: r[0], w: r[1], n: r[2] }))} cols={[{ key: "s", label: "Point", render: (x) => <b>{x.s}</b> }, { key: "w", label: "Attente moyenne", align: "right" }, { key: "n", label: "Patients servis", align: "right" }]} /></Panel>
      <Panel title="Évolution de l'attente à l'accueil (minutes)" className="xl:col-span-2"><Bars values={[46, 44, 41, 38, 33, 30, 27, 24, 21, 19, 17, 14]} labels={MONTHS} highlightLast /><p className="mt-2 text-xs text-muted">Depuis la prise de rendez-vous en ligne et les tickets, l&apos;attente à l&apos;accueil a été divisée par trois.</p></Panel>
    </div>
  );
}

/* ================================================================ Imagerie (RIS et PACS) */
type Exam = { id: string; p: string; type: string; mod: string; status: string; urgent: boolean; prescr: string; dlp?: number };
const SLOTS = Array.from({ length: 27 }, (_, k) => `${String(8 + Math.floor(k / 3)).padStart(2, "0")}:${String((k % 3) * 20).padStart(2, "0")}`);
export function Imagerie() {
  const { patient, toast } = useDemo();
  const [tab, setTab] = useState("worklist");
  const [exams, setExams] = useState<Exam[]>([
    { id: "IM-2611", p: "p1", type: "Radiographie thoracique", mod: "CR", status: "À interpréter", urgent: true, prescr: "Dr Cheikh Fall" },
    { id: "IM-2610", p: "p7", type: "Scanner cérébral sans injection", mod: "CT", status: "À interpréter", urgent: true, prescr: "Dr Mamadou Thiam (urgences)", dlp: 1180 },
    { id: "IM-2609", p: "p12", type: "Échographie obstétricale", mod: "US", status: "Interprété", urgent: false, prescr: "Dr Ndèye Sow" },
    { id: "IM-2608", p: "p21", type: "Radiographie du poignet", mod: "CR", status: "Interprété", urgent: false, prescr: "Urgences" },
    { id: "IM-2612", p: "p30", type: "Scanner thoraco-abdominal injecté", mod: "CT", status: "Interprété", urgent: false, prescr: "Dr Aliou Ndiaye", dlp: 640 },
    { id: "IM-2607", p: "p33", type: "IRM du genou", mod: "MR", status: "Programmé", urgent: false, prescr: "Dr Omar Ka" },
  ]);
  const [booked, setBooked] = useState<Record<string, string>>({ "08:00": "p40", "08:20": "p41", "09:00": "p42", "09:40": "p43", "10:20": "p44", "11:00": "p45", "14:00": "p46", "14:40": "p47" });
  const [slot, setSlot] = useState<string | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [cr, setCr] = useState("");
  const [tele, setTele] = useState([["IM-2601", "Hôpital régional de Matam", "Scanner cérébral", "Dr Mbaye Sarr", "Répondu", "38 min"], ["IM-2603", "Hôpital de Tambacounda", "Radiographie thoracique", "Dr Mbaye Sarr", "Répondu", "1 h 05"], ["IM-2605", "Centre de santé de Kédougou", "Échographie abdominale", "—", "En attente", "—"]].map((r) => ({ id: r[0], from: r[1], type: r[2], rad: r[3], st: r[4], d: r[5] })));
  const e = exams.find((x) => x.id === sel);
  const TPL: Record<string, string> = { "Radiographie thoracique": "Indication : fièvre et toux.\nRésultat : pas de foyer de condensation. Pas d'épanchement pleural. Index cardio-thoracique normal.\nConclusion : radiographie thoracique normale.", "Scanner cérébral sans injection": "Indication : céphalées brutales.\nRésultat : pas d'hémorragie intra- ou extra-axiale. Pas d'effet de masse. Ventricules de taille normale.\nConclusion : scanner cérébral sans anomalie aiguë." };
  return (
    <>
      <ModuleHead id="imagerie" />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-5">
        <Kpi label="Examens du jour" value="64" />
        <Kpi label="À interpréter" value={exams.filter((x) => x.status === "À interpréter").length} tone="warn" />
        <Kpi label="Créneaux libres au scanner" value={SLOTS.length - Object.keys(booked).length} />
        <Kpi label="Délai de compte rendu" value="3 h 20" delta="−1 h 40" tone="ok" />
        <Kpi label="Doses au-dessus du niveau de référence" value={exams.filter((x) => (x.dlp ?? 0) > 1000).length} tone="warn" />
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "worklist", label: "Liste de travail" }, { id: "planning", label: "Planning du scanner" }, { id: "tele", label: "Téléradiologie", count: tele.filter((x) => x.st === "En attente").length }, { id: "dose", label: "Doses de rayons" }]} />
      <div className="mt-5">
        {tab === "worklist" && <Panel pad={false}><Table rows={exams} onRow={(x) => { setSel(x.id); setCr(""); }} filters={[{ label: "Modalité", options: ["CR", "CT", "MR", "US"], get: (x) => x.mod }, { label: "Statut", options: ["À interpréter", "Interprété", "Programmé"], get: (x) => x.status }]} cols={[{ key: "id", label: "N°", render: (x) => <b>{x.id}</b> }, { key: "p", label: "Patient", render: (x) => { const y = patient(x.p); return y ? fullName(y) : ""; } }, { key: "type", label: "Examen" }, { key: "mod", label: "Modalité", render: (x) => <Badge tone="info">{x.mod}</Badge> }, { key: "prescr", label: "Prescripteur" }, { key: "urgent", label: "Priorité", render: (x) => x.urgent ? <Badge tone="danger">Urgent</Badge> : <Badge>Normal</Badge> }, { key: "status", label: "Statut", render: (x) => <Status s={x.status === "À interpréter" ? "En attente" : x.status === "Interprété" ? "Validé" : "Programmée"} /> }]} /></Panel>}
        {tab === "planning" && <Panel title="Scanner — mardi 17 novembre" sub="Cliquez sur un créneau libre pour programmer un examen"><div className="grid grid-cols-3 gap-2 sm:grid-cols-6 lg:grid-cols-9">{SLOTS.map((s) => { const pid = booked[s]; const p = pid ? patient(pid) : undefined; return <button key={s} onClick={() => !pid && setSlot(s)} className={cx("rounded-lg border p-2 text-left text-xs", pid ? "border-info/30 bg-info-soft" : "border-dashed border-line hover:border-primary hover:bg-primary-soft/40")}><b>{s}</b><div className="truncate">{p ? `${p.firstName[0]}. ${p.lastName}` : "libre"}</div></button>; })}</div></Panel>}
        {tab === "tele" && <Panel pad={false} title="Examens envoyés par les structures sans radiologue"><Table rows={tele} cols={[{ key: "id", label: "N°", render: (x) => <b>{x.id}</b> }, { key: "from", label: "Structure" }, { key: "type", label: "Examen" }, { key: "rad", label: "Radiologue" }, { key: "d", label: "Délai de réponse" }, { key: "st", label: "Statut", render: (x) => <Status s={x.st} /> }, { key: "a", label: "", render: (x) => x.st === "En attente" ? <Btn sm onClick={() => { setTele(tele.map((y) => (y.id === x.id ? { ...y, st: "Répondu", rad: "Dr Mbaye Sarr", d: "24 min" } : y))); toast("Compte rendu envoyé à la structure demandeuse"); }}>Interpréter</Btn> : null }]} /></Panel>}
        {tab === "dose" && <Panel pad={false} title="Suivi des doses délivrées (scanner)" sub="Comparées au niveau de référence local fixé par le service"><Table rows={exams.filter((x) => x.dlp)} cols={[{ key: "id", label: "Examen", render: (x) => <b>{x.id}</b> }, { key: "type", label: "Type" }, { key: "dlp", label: "Dose (mGy.cm)", align: "right" }, { key: "ref", label: "Référence", render: (x) => (x.type.includes("cérébral") ? "1 000" : "800"), align: "right" }, { key: "s", label: "", render: (x) => (x.dlp ?? 0) > (x.type.includes("cérébral") ? 1000 : 800) ? <Badge tone="warn">au-dessus : protocole à revoir</Badge> : <Badge tone="ok">conforme</Badge> }]} /></Panel>}
      </div>
      <Modal open={!!slot} onClose={() => setSlot(null)} title={`Programmer un scanner à ${slot}`}><PatientPicker onPick={(x) => { setBooked({ ...booked, [slot!]: x.id }); setSlot(null); toast(`Scanner programmé à ${slot} : convocation et consignes envoyées par SMS`); }} /></Modal>
      <Drawer wide open={!!e} onClose={() => setSel(null)} title={e?.type ?? ""}>
        {e && patient(e.p) && <>
          <PatientBanner p={patient(e.p)!} compact />
          <div className="mt-4 grid aspect-[4/3] place-items-center rounded-xl bg-black"><svg viewBox="0 0 200 150" className="h-4/5"><ellipse cx="100" cy="80" rx="70" ry="60" fill="#333" /><ellipse cx="72" cy="80" rx="26" ry="45" fill="#111" /><ellipse cx="128" cy="80" rx="26" ry="45" fill="#111" /><rect x="96" y="20" width="8" height="120" fill="#555" />{[30, 45, 60, 75, 90, 105].map((y) => <path key={y} d={`M40 ${y} Q100 ${y + 12} 160 ${y}`} stroke="#666" fill="none" strokeWidth="3" />)}</svg></div>
          <div className="mt-2 text-xs text-muted">Visionneuse : zoom, contraste, mesures · images archivées dans le PACS</div>
          <div className="mt-4"><Field label="Compte rendu"><textarea value={cr} onChange={(x) => setCr(x.target.value)} className="min-h-28 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm" placeholder="Indication, technique, résultats, conclusion…" /></Field></div>
          <div className="mt-3 flex flex-wrap gap-2"><Btn v="soft" onClick={() => setCr(TPL[e.type] ?? "Indication :\nTechnique :\nRésultat :\nConclusion :")}>Modèle</Btn><Btn disabled={!cr} onClick={() => { setExams(exams.map((x) => (x.id === e.id ? { ...x, status: "Interprété" } : x))); toast("Compte rendu signé : prescripteur prévenu, DPI national mis à jour"); setSel(null); }}>Signer</Btn><Btn v="secondary" onClick={() => toast("Avis demandé au radiologue de garde")}>Demander un second avis</Btn></div>
        </>}
      </Drawer>
    </>
  );
}

/* ================================================================ Magasins et stocks */
export function Stocks() {
  const { stock, restock, toast } = useDemo();
  const [tab, setTab] = useState("etat");
  const [count, setCount] = useState<Record<string, number>>({});
  const [dot, setDot] = useState([["DOT-221", "Urgences", "Paracétamol 1 g inj. × 200, Gants × 40 boîtes", "Demande"], ["DOT-222", "Maternité", "Ocytocine × 100, Kits d'accouchement × 30", "Demande"], ["DOT-219", "Bloc opératoire", "Fils de suture × 120, Compresses × 50 paquets", "Validée"], ["DOT-218", "Pédiatrie", "SRO × 300, Artésunate × 60", "Livrée"]].map((r) => ({ id: r[0], svc: r[1], lines: r[2], st: r[3] })));
  const [moves, setMoves] = useState([["15/11 09:12", "Sortie", "Paracétamol 500 mg", "−240", "Dotation médecine"], ["15/11 08:40", "Entrée", "Artéméther-luméfantrine", "+600", "Livraison SEN-PNA"], ["14/11 17:05", "Sortie", "Amoxicilline 500 mg", "−90", "Pharmacie → patients"], ["14/11 11:30", "Transfert", "Ceftriaxone 1 g", "−50", "Magasin central → Urgences"]].map((r, i) => ({ id: String(i), t: r[0], type: r[1], art: r[2], q: r[3], motif: r[4] })));
  const low = stock.filter((d) => d.stock <= d.min);
  const val = stock.reduce((a, d) => a + d.stock * d.price, 0);
  const exp = [...stock].sort((a, b) => a.expiry.localeCompare(b.expiry)).slice(0, 8);
  const inv = stock.slice(0, 8);
  return (
    <>
      <ModuleHead id="stocks" />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-5">
        <Kpi label="Valeur du stock (pharmacie)" value={fcfa(val)} />
        <Kpi label="Articles sous le seuil" value={low.length} tone="danger" />
        <Kpi label="Lots périmant sous 3 mois" value={stock.filter((d) => d.expiry < "2027-03").length} tone="warn" />
        <Kpi label="Demandes des services" value={dot.filter((x) => x.st === "Demande").length} />
        <Kpi label="Écart du dernier inventaire" value="0,4 %" tone="ok" />
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "etat", label: "État des stocks" }, { id: "dotations", label: "Demandes des services", count: dot.filter((x) => x.st === "Demande").length }, { id: "inventaire", label: "Inventaire tournant" }, { id: "peremptions", label: "Péremptions" }, { id: "mouvements", label: "Mouvements" }]} />
      <div className="mt-5">
        {tab === "etat" && <div className="grid gap-6 xl:grid-cols-[1fr_360px]"><Panel pad={false}><Table rows={stock.map((d) => ({ ...d, id: d.code }))} search={(d) => d.name} cols={[{ key: "name", label: "Article", render: (d) => <b>{d.name}</b> }, { key: "form", label: "Forme" }, { key: "stock", label: "Stock", render: (d) => <div className="w-32"><div className="flex justify-between text-xs"><b className={cx(d.stock <= d.min && "text-danger")}>{d.stock}</b><span className="text-muted">seuil {d.min}</span></div><Progress value={Math.min(100, (d.stock / (d.min * 3)) * 100)} tone={d.stock <= d.min ? "danger" : "ok"} /></div>, value: (d) => d.stock }, { key: "j", label: "Couverture", render: (d) => `${Math.max(1, Math.round(d.stock / Math.max(1, d.min / 10)))} j`, align: "right" }, { key: "v", label: "Valeur", render: (d) => fcfa(d.stock * d.price), align: "right" }]} /></Panel>
          <Panel title="Réapprovisionnement suggéré"><ul className="flex flex-col gap-2 text-sm">{low.map((d) => <li key={d.code} className="flex items-center justify-between gap-2 rounded-lg bg-bg px-3 py-2"><span><b>{d.name}</b><br /><span className="text-xs text-danger">{d.stock} en stock · seuil {d.min}</span></span><Btn sm v="soft" onClick={() => { restock(d.code, d.min * 3); setMoves([{ id: String(Date.now()), t: "15/11 maintenant", type: "Entrée", art: d.name, q: `+${d.min * 3}`, motif: "Commande SEN-PNA" }, ...moves]); toast(`Commande de ${d.min * 3} × ${d.name} envoyée à la SEN-PNA`); }}>Commander</Btn></li>)}{low.length === 0 && <li className="text-muted">Aucun article sous le seuil.</li>}</ul></Panel></div>}
        {tab === "dotations" && <Panel pad={false}><Table rows={dot} cols={[{ key: "id", label: "N°", render: (x) => <b>{x.id}</b> }, { key: "svc", label: "Service" }, { key: "lines", label: "Articles demandés" }, { key: "st", label: "Statut", render: (x) => <Status s={x.st} /> }, { key: "a", label: "", render: (x) => x.st === "Demande" ? <Btn sm onClick={() => { setDot(dot.map((y) => (y.id === x.id ? { ...y, st: "Validée" } : y))); setMoves([{ id: String(Date.now()), t: "15/11 maintenant", type: "Sortie", art: x.lines.split(",")[0], q: "−", motif: `Dotation ${x.svc}` }, ...moves]); toast(`Dotation ${x.svc} validée : bon de sortie imprimé, stock décrémenté`); }}>Valider et servir</Btn> : x.st === "Validée" ? <Btn sm v="soft" onClick={() => { setDot(dot.map((y) => (y.id === x.id ? { ...y, st: "Livrée" } : y))); toast("Réception confirmée par le service"); }}>Livrer</Btn> : null }]} /></Panel>}
        {tab === "inventaire" && <Panel title="Inventaire tournant — étagère A (8 articles)" sub="Saisissez les quantités comptées : les écarts sont calculés et l'ajustement est tracé">
          <table className="w-full text-sm"><thead className="text-xs uppercase text-muted"><tr><th className="py-2 text-left">Article</th><th className="text-right">Théorique</th><th className="w-32 text-right">Compté</th><th className="text-right">Écart</th></tr></thead><tbody className="divide-y divide-line">{inv.map((d) => { const c = count[d.code]; const diff = c === undefined ? 0 : c - d.stock; return <tr key={d.code}><td className="py-1.5"><b>{d.name}</b></td><td className="text-right">{d.stock}</td><td className="text-right"><Input type="number" value={c ?? ""} onChange={(e) => setCount({ ...count, [d.code]: Number(e.target.value) })} className="ml-auto w-24" /></td><td className={cx("text-right font-bold", diff < 0 ? "text-danger" : diff > 0 ? "text-info" : "text-muted")}>{c === undefined ? "—" : diff > 0 ? `+${diff}` : diff}</td></tr>; })}</tbody></table>
          <div className="mt-4 flex gap-2"><Btn v="ghost" onClick={() => setCount(Object.fromEntries(inv.map((d, k) => [d.code, d.stock - (k === 2 ? 4 : k === 5 ? -2 : 0)])))}>Remplir (démo)</Btn><Btn disabled={!Object.keys(count).length} onClick={() => { for (const d of inv) if (count[d.code] !== undefined && count[d.code] !== d.stock) restock(d.code, count[d.code] - d.stock); toast("Inventaire validé : écarts ajustés et justifiés, procès-verbal généré"); setCount({}); }}>Valider l&apos;inventaire</Btn></div>
        </Panel>}
        {tab === "peremptions" && <Panel pad={false} title="Lots à utiliser en premier (premier périmé, premier sorti)"><Table rows={exp.map((d) => ({ ...d, id: d.code }))} cols={[{ key: "name", label: "Article", render: (d) => <b>{d.name}</b> }, { key: "lot", label: "Lot" }, { key: "expiry", label: "Péremption", render: (d) => <span className={cx(d.expiry < "2027-03" && "font-bold text-warn")}>{d.expiry.split("-").reverse().join("/")}</span> }, { key: "stock", label: "Quantité", align: "right" }, { key: "a", label: "", render: (d) => d.expiry < "2027-03" ? <Btn sm v="soft" onClick={() => toast(`Proposition envoyée aux services : utiliser en priorité ${d.name} (lot ${d.lot})`)}>Alerter les services</Btn> : null }]} /></Panel>}
        {tab === "mouvements" && <Panel pad={false}><Table rows={moves} cols={[{ key: "t", label: "Date" }, { key: "type", label: "Type", render: (x) => <Badge tone={x.type === "Entrée" ? "ok" : x.type === "Sortie" ? "info" : "violet"}>{x.type}</Badge> }, { key: "art", label: "Article", render: (x) => <b>{x.art}</b> }, { key: "q", label: "Quantité", align: "right" }, { key: "motif", label: "Motif" }]} /></Panel>}
      </div>
    </>
  );
}

/* ================================================================ Mon espace (selon le profil) */
export function MonEspace() {
  const { role, labs, rx, invoices, appointments, er, stock, claims, beds, patient } = useDemo();
  const r = ROLES.find((x) => x.id === role)!;
  const crit = labs.filter((l) => l.critical);
  const tasks: Record<string, { label: string; value: number | string; href: string; tone?: "danger" | "warn" | "ok" }[]> = {
    direction: [{ label: "Occupation des lits", value: `${Math.round((beds.filter((b) => b.status === "Occupé").length / beds.length) * 100)} %`, href: "/demo/lits" }, { label: "Factures à encaisser", value: invoices.filter((i) => i.status === "À payer").length, href: "/demo/caisse" }, { label: "Demandes de remboursement rejetées", value: claims.filter((c) => c.status === "Rejetée").length, href: "/demo/tiers-payant", tone: "danger" }, { label: "Événements indésirables à analyser", value: 3, href: "/demo/qualite", tone: "warn" }],
    medecin: [{ label: "Patients arrivés à voir", value: appointments.filter((a) => a.status === "Arrivé").length, href: "/demo/consultations" }, { label: "Résultats critiques", value: crit.length, href: "/demo/laboratoire", tone: "danger" }, { label: "Écrits d'étudiants à contresigner", value: 3, href: "/demo/enseignement", tone: "warn" }, { label: "Avis de télémédecine en attente", value: 2, href: "/demo/telemedecine" }],
    infirmier: [{ label: "Doses à administrer", value: 87, href: "/demo/administration" }, { label: "Patients à réévaluer (NEWS ≥ 5)", value: 2, href: "/demo/hospitalisation", tone: "danger" }, { label: "Urgences en attente", value: er.filter((e) => e.status === "Attente").length, href: "/demo/urgences", tone: "warn" }, { label: "Alarmes de réanimation", value: 3, href: "/demo/reanimation", tone: "danger" }],
    accueil: [{ label: "Rendez-vous du jour", value: appointments.length, href: "/demo/rendez-vous" }, { label: "Patients en attente d'arrivée", value: appointments.filter((a) => a.status === "Prévu").length, href: "/demo/rendez-vous" }, { label: "Lits libres", value: beds.filter((b) => b.status === "Libre").length, href: "/demo/admission", tone: "ok" }, { label: "Tickets en attente", value: 31, href: "/demo/file-attente" }],
    labo: [{ label: "Demandes à traiter", value: labs.filter((l) => l.status !== "Validé").length, href: "/demo/laboratoire" }, { label: "Urgences", value: labs.filter((l) => l.urgent && l.status !== "Validé").length, href: "/demo/laboratoire", tone: "danger" }, { label: "Valeurs critiques à téléphoner", value: crit.length, href: "/demo/laboratoire", tone: "danger" }, { label: "Poches de sang en demande", value: 3, href: "/demo/banque-sang" }],
    pharmacie: [{ label: "Ordonnances à dispenser", value: rx.filter((x) => x.status === "À dispenser").length, href: "/demo/pharmacie" }, { label: "Articles sous le seuil", value: stock.filter((d) => d.stock <= d.min).length, href: "/demo/stocks", tone: "danger" }, { label: "Demandes des services", value: 2, href: "/demo/stocks" }, { label: "Lots périmant sous 3 mois", value: stock.filter((d) => d.expiry < "2027-03").length, href: "/demo/stocks", tone: "warn" }],
    caisse: [{ label: "Factures à encaisser", value: invoices.filter((i) => i.status === "À payer" || i.status === "Partielle").length, href: "/demo/caisse" }, { label: "Avoirs à rembourser", value: 2, href: "/demo/caisse", tone: "warn" }, { label: "Cautions à encaisser", value: 4, href: "/demo/facturation?tab=sejours" }, { label: "Clôture de caisse", value: "ce soir", href: "/demo/caisse" }],
    ministere: [{ label: "Hôpitaux connectés", value: "34 / 41", href: "/demo/vue-nationale" }, { label: "Alertes épidémiques", value: 2, href: "/demo/vue-nationale", tone: "danger" }, { label: "Rapports DHIS2 à temps", value: "94 %", href: "/demo/rapports-nationaux", tone: "ok" }, { label: "Arriérés Plan Sésame", value: "22 M", href: "/demo/plan-sesame", tone: "warn" }],
  };
  const firstCrit = crit[0] ? patient(crit[0].patientId) : undefined;
  return (
    <section className="rounded-3xl border border-line bg-surface p-6 shadow-sm">
      <div className="flex flex-wrap items-end justify-between gap-2"><div><div className="text-xs font-bold uppercase tracking-wider text-primary">Mon espace</div><h2 className="text-xl font-bold">{r.label} — {r.who}</h2><p className="text-sm text-muted">Changez de profil en haut de l&apos;écran : chaque métier voit d&apos;abord ses propres tâches.</p></div></div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{tasks[role].map((t) => <Link key={t.label} href={t.href} className={cx("rounded-2xl border p-4 transition hover:-translate-y-0.5 hover:shadow-md", t.tone === "danger" ? "border-danger/30 bg-danger-soft" : t.tone === "warn" ? "border-warn/40 bg-warn-soft" : t.tone === "ok" ? "border-ok/30 bg-ok-soft" : "border-line bg-bg")}><div className="text-3xl font-black">{t.value}</div><div className="text-sm">{t.label}</div></Link>)}</div>
      {(role === "medecin" || role === "labo") && firstCrit && <div className="mt-3 rounded-xl bg-danger px-4 py-2 text-sm font-semibold text-white">⚠ Résultat critique : {crit[0].critical} — {fullName(firstCrit)}</div>}
    </section>
  );
}
export const _d4 = [HBars, KV, Drawer, ago];
