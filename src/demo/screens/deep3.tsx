"use client";
import { useState } from "react";
import { MONTHS, fullName } from "../data";
import { ModuleHead } from "../shell";
import { fcfa, useDemo } from "../store";
import { Badge, Bars, Btn, Donut, Drawer, Field, HBars, Input, KV, Kpi, Lines, Modal, Panel, Progress, Select, Status, Table, Tabs, Textarea, cx } from "../ui";

const rows = <T extends string[]>(a: T[], keys: string[]) => a.map((r, i) => ({ id: String(i), ...Object.fromEntries(keys.map((k, j) => [k, r[j]])) }) as Record<string, string> & { id: string });
function Kanban<T extends { id: string }>({ cols, items, colOf, render, onMove }: { cols: string[]; items: T[]; colOf: (x: T) => string; render: (x: T) => React.ReactNode; onMove: (x: T, to: string) => void }) {
  return (
    <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(${cols.length}, minmax(180px, 1fr))` }}>
      {cols.map((c, k) => { const list = items.filter((x) => colOf(x) === c); return (
        <div key={c} className="rounded-2xl border border-line bg-surface">
          <div className="flex justify-between border-b border-line px-3 py-2 text-sm"><b>{c}</b><span className="rounded-full bg-bg px-2 text-xs">{list.length}</span></div>
          <div className="flex flex-col gap-2 p-2">{list.map((x) => <div key={x.id} className="rounded-xl border border-line p-2.5 text-sm shadow-sm">{render(x)}{k < cols.length - 1 && <Btn sm v="soft" className="mt-2" onClick={() => onMove(x, cols[k + 1])}>→ {cols[k + 1]}</Btn>}</div>)}{list.length === 0 && <p className="py-4 text-center text-xs text-muted">—</p>}</div>
        </div>); })}
    </div>
  );
}

/* ================================================================ Spécialités */
const TEETH = [18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28, 48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38];
const TSTATE = ["Saine", "Carie", "Soignée", "Absente", "Couronne"] as const;
const TCOL: Record<string, string> = { Saine: "bg-surface", Carie: "bg-danger text-white", Soignée: "bg-info text-white", Absente: "bg-muted/40 line-through", Couronne: "bg-warn text-white" };
export function Specialites() {
  const { toast } = useDemo();
  const [tab, setTab] = useState("dialyse");
  const [teeth, setTeeth] = useState<Record<number, string>>({ 16: "Carie", 26: "Soignée", 36: "Absente", 46: "Couronne", 24: "Carie" });
  const [seance, setSeance] = useState({ avant: 68.4, apres: 66.2, sec: 66.0, duree: 4, kt: 1.3 });
  const [oph, setOph] = useState({ od: "8/10", og: "3/10", tod: 16, tog: 27 });
  const DIA = rows([["Générateur 1", "Moussa DIENG", "Awa FAYE", "Ibrahima SALL", "Disponible"], ["Générateur 2", "Fatou NDIAYE", "Omar SY", "—", "Disponible"], ["Générateur 3", "Coumba BA", "—", "Babacar GUEYE", "Disponible"], ["Générateur 4", "—", "—", "—", "En panne"], ["Générateur 5", "Mamadou KANE", "Seynabou DIOP", "Aliou CISSÉ", "Disponible"]], ["poste", "matin", "midi", "soir", "statut"]);
  const uf = +(seance.avant - seance.apres).toFixed(1);
  return (
    <>
      <ModuleHead id="specialites" />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi label="Spécialités couvertes" value="24" />
        <Kpi label="Consultations spécialisées / mois" value="6 240" />
        <Kpi label="Séances de dialyse / mois" value="1 150" hint="gratuites, remboursées par l'État" />
        <Kpi label="Délai d'un rendez-vous spécialisé" value="9 jours" delta="−12 jours" tone="ok" />
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "dialyse", label: "Hémodialyse" }, { id: "dentaire", label: "Odontologie" }, { id: "ophtalmo", label: "Ophtalmologie" }, { id: "rcp", label: "Réunions de concertation (RCP)" }]} />
      <div className="mt-5">
        {tab === "dialyse" && <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
          <Panel title="Planning des générateurs (3 séances par jour)" pad={false}><Table rows={DIA} cols={[{ key: "poste", label: "Poste", render: (x) => <b>{x.poste}</b> }, { key: "matin", label: "Matin" }, { key: "midi", label: "Midi" }, { key: "soir", label: "Soir" }, { key: "statut", label: "État", render: (x) => <Status s={x.statut} /> }]} /></Panel>
          <Panel title="Fiche de séance — Moussa DIENG">
            <div className="grid grid-cols-2 gap-3"><Field label="Poids avant (kg)"><Input type="number" step="0.1" value={seance.avant} onChange={(e) => setSeance({ ...seance, avant: Number(e.target.value) })} /></Field><Field label="Poids après (kg)"><Input type="number" step="0.1" value={seance.apres} onChange={(e) => setSeance({ ...seance, apres: Number(e.target.value) })} /></Field><Field label="Poids sec (kg)"><Input type="number" step="0.1" value={seance.sec} onChange={(e) => setSeance({ ...seance, sec: Number(e.target.value) })} /></Field><Field label="Kt/V"><Input type="number" step="0.1" value={seance.kt} onChange={(e) => setSeance({ ...seance, kt: Number(e.target.value) })} /></Field></div>
            <KV items={[["Ultrafiltration", `${String(uf).replace(".", ",")} l`], ["Écart au poids sec", `${String(+(seance.apres - seance.sec).toFixed(1)).replace(".", ",")} kg`], ["Dose de dialyse", seance.kt >= 1.2 ? "suffisante (Kt/V ≥ 1,2)" : "insuffisante : allonger la séance"]]} />
            <Btn className="mt-3" onClick={() => toast("Séance enregistrée et comptée pour le remboursement de l'État")}>Clôturer la séance</Btn>
          </Panel>
        </div>}
        {tab === "dentaire" && <Panel title="Schéma dentaire — Babacar SECK, 42 ans" sub="Cliquez sur une dent pour changer son état">
          <div className="mx-auto max-w-3xl">{[TEETH.slice(0, 16), TEETH.slice(16)].map((row, k) => <div key={k} className={cx("grid grid-cols-16 gap-1", k === 1 && "mt-3")} style={{ gridTemplateColumns: "repeat(16, minmax(0, 1fr))" }}>{row.map((t) => { const st = teeth[t] ?? "Saine"; return <button key={t} onClick={() => setTeeth({ ...teeth, [t]: TSTATE[(TSTATE.indexOf(st as (typeof TSTATE)[number]) + 1) % TSTATE.length] })} title={st} className={cx("aspect-[3/4] rounded-md border border-line text-[11px] font-bold", TCOL[st])}>{t}</button>; })}</div>)}</div>
          <div className="mt-4 flex flex-wrap justify-center gap-2 text-xs">{TSTATE.map((s) => <span key={s} className={cx("rounded px-2 py-0.5 font-semibold", TCOL[s], s === "Saine" && "border border-line")}>{s} · {s === "Saine" ? 32 - Object.values(teeth).filter((x) => x !== "Saine").length : Object.values(teeth).filter((x) => x === s).length}</span>)}</div>
          <div className="mt-4 flex justify-center"><Btn onClick={() => toast("Plan de traitement généré et chiffré : 3 soins, 1 couronne")}>Générer le plan de traitement</Btn></div>
        </Panel>}
        {tab === "ophtalmo" && <div className="grid gap-6 xl:grid-cols-2">
          <Panel title="Examen — Coumba LÔ, 76 ans"><div className="grid grid-cols-2 gap-3"><Field label="Acuité visuelle œil droit"><Select value={oph.od} onChange={(e) => setOph({ ...oph, od: e.target.value })}>{["10/10", "8/10", "5/10", "3/10", "1/10", "Compte les doigts"].map((x) => <option key={x}>{x}</option>)}</Select></Field><Field label="Acuité visuelle œil gauche"><Select value={oph.og} onChange={(e) => setOph({ ...oph, og: e.target.value })}>{["10/10", "8/10", "5/10", "3/10", "1/10", "Compte les doigts"].map((x) => <option key={x}>{x}</option>)}</Select></Field><Field label="Tension oculaire OD (mmHg)"><Input type="number" value={oph.tod} onChange={(e) => setOph({ ...oph, tod: Number(e.target.value) })} /></Field><Field label="Tension oculaire OG (mmHg)"><Input type="number" value={oph.tog} onChange={(e) => setOph({ ...oph, tog: Number(e.target.value) })} /></Field></div>
            {(oph.tod > 21 || oph.tog > 21) && <div className="mt-3 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">⚠ Tension oculaire supérieure à 21 mmHg : suspicion de glaucome, champ visuel et fond d&apos;œil.</div>}
            {(["3/10", "1/10", "Compte les doigts"].includes(oph.og) || ["3/10", "1/10", "Compte les doigts"].includes(oph.od)) && <div className="mt-2 rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">Baisse d&apos;acuité importante chez une patiente de 76 ans : rechercher une cataracte (chirurgie couverte par le Plan Sésame).</div>}
          </Panel>
          <Panel title="Activité du service"><HBars items={[{ label: "Consultations", value: 684 }, { label: "Chirurgies de la cataracte", value: 62 }, { label: "Dépistages du glaucome", value: 140 }, { label: "Lunettes prescrites", value: 211 }]} /></Panel>
        </div>}
        {tab === "rcp" && <Panel pad={false}><Table rows={rows([["18/11", "Oncologie digestive", "6", "2 chirurgies, 3 chimiothérapies, 1 soins de support"], ["20/11", "Gynéco-oncologie", "4", "Comptes rendus envoyés aux médecins traitants"], ["25/11", "Cardiologie — valvulopathies", "3", "1 évacuation sanitaire proposée"], ["27/11", "Neurochirurgie", "2", "À venir"]], ["date", "rcp", "n", "d"])} cols={[{ key: "date", label: "Date" }, { key: "rcp", label: "RCP", render: (x) => <b>{x.rcp}</b> }, { key: "n", label: "Dossiers", align: "right" }, { key: "d", label: "Décisions" }]} /></Panel>}
      </div>
    </>
  );
}

/* ================================================================ Anatomopathologie */
type AP = { id: string; patient: string; type: string; organe: string; service: string; step: string; urgent: boolean };
const AP_STEPS = ["Reçu", "Macroscopie", "Coupes et colorations", "Lecture", "Signé"];
export function Anapath() {
  const { toast } = useDemo();
  const [tab, setTab] = useState("flux");
  const [items, setItems] = useState<AP[]>([["AP-2611", "Femme, 46 ans", "Biopsie", "Sein", "Gynécologie", "Lecture", true], ["AP-2610", "Femme, 38 ans", "Frottis", "Col de l'utérus", "Gynécologie", "Signé", false], ["AP-2609", "Homme, 63 ans", "Biopsie", "Prostate", "Urologie", "Coupes et colorations", false], ["AP-2608", "Homme, 55 ans", "Pièce opératoire", "Estomac", "Chirurgie", "Macroscopie", true], ["AP-2607", "Femme, 51 ans", "Cytoponction", "Thyroïde", "ORL", "Reçu", false], ["AP-2612", "Homme, 40 ans", "Biopsie", "Foie", "Hépato-gastro", "Reçu", true]].map((r) => ({ id: r[0] as string, patient: r[1] as string, type: r[2] as string, organe: r[3] as string, service: r[4] as string, step: r[5] as string, urgent: r[6] as boolean })));
  const [cr, setCr] = useState({ type: "Carcinome canalaire infiltrant", grade: "2", taille: 22, marges: "Saines (> 2 mm)", re: "Positifs (90 %)", her2: "Négatif" });
  return (
    <>
      <ModuleHead id="anapath" />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi label="Prélèvements en cours" value={items.filter((x) => x.step !== "Signé").length} />
        <Kpi label="Urgents" value={items.filter((x) => x.urgent && x.step !== "Signé").length} tone="danger" />
        <Kpi label="Délai moyen de diagnostic" value="9 jours" delta="−6 jours" tone="ok" />
        <Kpi label="Cancers déclarés au registre ce mois" value="41" />
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "flux", label: "Circuit des prélèvements" }, { id: "cr", label: "Compte rendu structuré" }, { id: "registre", label: "Registre des cancers" }]} />
      <div className="mt-5 overflow-x-auto">
        {tab === "flux" && <Kanban cols={AP_STEPS} items={items} colOf={(x) => x.step} onMove={(x, to) => { setItems(items.map((y) => (y.id === x.id ? { ...y, step: to } : y))); toast(to === "Signé" ? "Compte rendu signé : médecin prescripteur prévenu, cas déclaré au registre des cancers" : `${x.id} : ${to}`); }} render={(x) => <><div className="flex justify-between"><b className="font-mono text-xs">{x.id}</b>{x.urgent && <Badge tone="danger">urgent</Badge>}</div><div>{x.type} · {x.organe}</div><div className="text-xs text-muted">{x.patient} · {x.service}</div></>} />}
        {tab === "cr" && <div className="grid gap-6 xl:grid-cols-2">
          <Panel title="AP-2611 — biopsie du sein" sub="Compte rendu structuré : chaque donnée est exploitable pour le registre et la recherche">
            <div className="grid gap-3"><Field label="Type histologique"><Select value={cr.type} onChange={(e) => setCr({ ...cr, type: e.target.value })}>{["Carcinome canalaire infiltrant", "Carcinome lobulaire infiltrant", "Carcinome in situ", "Lésion bénigne (fibroadénome)"].map((x) => <option key={x}>{x}</option>)}</Select></Field>
              <div className="grid grid-cols-3 gap-3"><Field label="Grade (SBR)"><Select value={cr.grade} onChange={(e) => setCr({ ...cr, grade: e.target.value })}>{["1", "2", "3"].map((x) => <option key={x}>{x}</option>)}</Select></Field><Field label="Taille (mm)"><Input type="number" value={cr.taille} onChange={(e) => setCr({ ...cr, taille: Number(e.target.value) })} /></Field><Field label="HER2"><Select value={cr.her2} onChange={(e) => setCr({ ...cr, her2: e.target.value })}>{["Négatif", "Positif"].map((x) => <option key={x}>{x}</option>)}</Select></Field></div>
              <Field label="Récepteurs hormonaux"><Input value={cr.re} onChange={(e) => setCr({ ...cr, re: e.target.value })} /></Field></div>
          </Panel>
          <Panel title="Synthèse générée"><p className="text-sm">{cr.type}, grade {cr.grade}, {cr.taille} mm, récepteurs hormonaux {cr.re.toLowerCase()}, HER2 {cr.her2.toLowerCase()}.</p><KV items={[["Stade tumoral (T)", cr.taille <= 20 ? "T1" : cr.taille <= 50 ? "T2" : "T3"], ["Code CIM-O-3", "C50.9 / 8500/3"], ["Orientation", "Présentation en RCP de gynéco-oncologie"]]} /><Btn className="mt-3" onClick={() => toast("Compte rendu signé et inscrit à la prochaine RCP")}>Signer et inscrire en RCP</Btn></Panel>
        </div>}
        {tab === "registre" && <div className="grid gap-6 xl:grid-cols-2"><Panel title="Cancers diagnostiqués en 2026 (localisations)"><HBars items={[{ label: "Col de l'utérus", value: 118 }, { label: "Sein", value: 104 }, { label: "Foie", value: 61 }, { label: "Prostate", value: 57 }, { label: "Estomac", value: 22 }, { label: "Lymphomes", value: 19 }]} /></Panel><Panel title="Transmission"><p className="text-sm">Chaque cancer confirmé alimente automatiquement le registre national des cancers, sans ressaisie.</p></Panel></div>}
      </div>
    </>
  );
}

/* ================================================================ Stérilisation */
type Box = { id: string; content: string; step: string; dest: string; cycle?: string; patient?: string };
const ST_STEPS = ["Lavage", "Conditionnement", "Stérilisation", "Stockée", "Utilisée"];
export function Sterilisation() {
  const { toast } = useDemo();
  const [tab, setTab] = useState("boites");
  const [boxes, setBoxes] = useState<Box[]>([{ id: "BX-CES-04", content: "Césarienne (52 instruments)", step: "Stockée", dest: "Bloc 3", cycle: "1108" }, { id: "BX-LAP-02", content: "Laparotomie (68 instruments)", step: "Utilisée", dest: "Bloc 1", cycle: "2241", patient: "Moussa SOW" }, { id: "BX-PET-11", content: "Petite chirurgie (18)", step: "Lavage", dest: "Urgences" }, { id: "BX-ORT-01", content: "Orthopédie (91)", step: "Stérilisation", dest: "Bloc 2", cycle: "2242" }, { id: "BX-ACC-07", content: "Accouchement (14)", step: "Conditionnement", dest: "Maternité" }, { id: "BX-CES-05", content: "Césarienne (52)", step: "Stockée", dest: "Bloc 3", cycle: "1109" }]);
  const [q, setQ] = useState("Moussa SOW");
  const cycles = rows([["2241", "Autoclave 1", "07:10", "134 °C · 18 min", "Conforme", "Conforme"], ["1108", "Autoclave 2", "07:45", "134 °C · 18 min", "Conforme", "Conforme"], ["1109", "Autoclave 2", "09:30", "134 °C · 18 min", "—", "Conforme"], ["2242", "Autoclave 1", "10:05", "131 °C · 12 min", "—", "Non conforme"]], ["cycle", "auto", "h", "plateau", "bowie", "statut"]);
  const temp = [25, 60, 95, 121, 128, 134, 134, 134, 134, 134, 110, 70];
  const tempBad = [25, 58, 92, 118, 126, 131, 131, 130, 131, 131, 108, 70];
  return (
    <>
      <ModuleHead id="sterilisation" />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi label="Boîtes traitées aujourd'hui" value="146" />
        <Kpi label="Cycles conformes" value="10 / 11" tone="warn" hint="1 cycle non conforme bloqué" />
        <Kpi label="Boîtes en circulation" value="412" />
        <Kpi label="Traçabilité boîte → patient" value="100 %" tone="ok" />
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "boites", label: "Circuit des boîtes" }, { id: "cycles", label: "Cycles d'autoclave" }, { id: "trace", label: "Traçabilité patient" }]} />
      <div className="mt-5 overflow-x-auto">
        {tab === "boites" && <Kanban cols={ST_STEPS} items={boxes} colOf={(x) => x.step} onMove={(x, to) => { if (to === "Stockée" && x.cycle === "2242") { toast("Libération refusée : le cycle 2242 n'est pas conforme (131 °C au lieu de 134 °C). Boîte à restériliser.", "danger"); return; } setBoxes(boxes.map((y) => (y.id === x.id ? { ...y, step: to, cycle: to === "Stérilisation" ? "2243" : y.cycle } : y))); toast(`${x.id} : ${to}`); }} render={(x) => <><b className="font-mono text-xs">{x.id}</b><div>{x.content}</div><div className="text-xs text-muted">{x.dest}{x.cycle ? ` · cycle ${x.cycle}` : ""}{x.patient ? ` · ${x.patient}` : ""}</div></>} />}
        {tab === "cycles" && <div className="grid gap-6 xl:grid-cols-2"><Panel title="Courbe de température des cycles"><Lines labels={["0", "2", "4", "6", "8", "10", "12", "14", "16", "18", "20", "22 min"]} series={[{ name: "Cycle 1109 (conforme)", values: temp, color: "#16a34a" }, { name: "Cycle 2242 (non conforme)", values: tempBad, color: "#dc2626" }]} refLine={{ value: 134, label: "134 °C" }} /></Panel><Panel pad={false} title="Registre des cycles"><Table rows={cycles} cols={[{ key: "cycle", label: "Cycle", render: (x) => <b>{x.cycle}</b> }, { key: "auto", label: "Autoclave" }, { key: "h", label: "Heure" }, { key: "plateau", label: "Plateau" }, { key: "bowie", label: "Bowie-Dick" }, { key: "statut", label: "Résultat", render: (x) => <Status s={x.statut} /> }]} /></Panel></div>}
        {tab === "trace" && <Panel title="Retrouver les instruments utilisés pour un patient (ou les patients d'une boîte)"><div className="flex gap-2"><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nom du patient ou n° de boîte" /><Btn onClick={() => toast("Recherche faite")}>Rechercher</Btn></div>{boxes.filter((b) => q && (b.patient?.toLowerCase().includes(q.toLowerCase()) || b.id.toLowerCase().includes(q.toLowerCase()))).map((b) => <div key={b.id} className="mt-4 rounded-xl bg-bg p-4 text-sm"><KV items={[["Boîte", b.id], ["Contenu", b.content], ["Cycle", `${b.cycle} — autoclave 1, 134 °C, conforme`], ["Utilisée pour", b.patient ?? "—"], ["Intervention", "Laparotomie, Bloc 1, 14/11"]]} /></div>)}<p className="mt-3 text-xs text-muted">En cas d&apos;alerte sur un lot ou un autoclave, la liste des patients concernés est obtenue en quelques secondes.</p></Panel>}
      </div>
    </>
  );
}

/* ================================================================ Coûts */
const COST_ACT: Record<string, [number, number, number, number, number, number]> = { "Césarienne (séjour de 5 jours)": [62000, 41000, 36000, 38000, 35000, 85000], "Accouchement normal": [24000, 9000, 8000, 11000, 9000, 25000], "Journée de médecine interne": [21000, 9500, 6100, 7000, 5000, 15000], "Séance d'hémodialyse": [14000, 9000, 29000, 9000, 9000, 0], "Scanner cérébral": [7000, 0, 6000, 4000, 18000, 60000], "Consultation de médecine": [3600, 0, 900, 2100, 1300, 5000] };
export function Couts() {
  const [act, setAct] = useState("Césarienne (séjour de 5 jours)");
  const [tarif, setTarif] = useState(COST_ACT[act][5]);
  const [pers, med, cons, log, amort, t0] = COST_ACT[act];
  const total = pers + med + cons + log + amort;
  const vol = act.startsWith("Césarienne") ? 214 : act.startsWith("Accouchement") ? 98 : act.startsWith("Journée") ? 1200 : act.startsWith("Séance") ? 1150 : act.startsWith("Scanner") ? 410 : 4800;
  return (
    <>
      <ModuleHead id="couts" />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi label="Coût complet de l'activité choisie" value={fcfa(total)} />
        <Kpi label="Tarif actuel" value={t0 ? fcfa(t0) : "Gratuit"} />
        <Kpi label="Écart par acte" value={fcfa(t0 - total)} tone={t0 - total >= 0 ? "ok" : "danger"} />
        <Kpi label="Impact mensuel" value={fcfa((t0 - total) * vol)} hint={`${vol.toLocaleString("fr-FR")} actes par mois`} tone={t0 - total >= 0 ? "ok" : "danger"} />
      </div>
      <div className="grid gap-6 xl:grid-cols-2">
        <Panel title="Décomposition du coût complet" actions={<Select value={act} onChange={(e) => { setAct(e.target.value); setTarif(COST_ACT[e.target.value][5]); }} className="w-auto">{Object.keys(COST_ACT).map((x) => <option key={x}>{x}</option>)}</Select>}>
          <Donut parts={[{ label: "Personnel", value: pers }, { label: "Médicaments", value: med }, { label: "Consommables", value: cons }, { label: "Logistique et hôtellerie", value: log }, { label: "Équipements (amortissement)", value: amort }]} center={`${Math.round(total / 1000)} k`} sub="FCFA par acte" />
        </Panel>
        <Panel title="Simulateur de tarif" sub="Pour préparer la négociation avec la CSU ou le Ministère">
          <Field label="Tarif ou forfait envisagé (FCFA)"><Input type="number" value={tarif} onChange={(e) => setTarif(Number(e.target.value))} /></Field>
          <KV items={[["Coût complet", fcfa(total)], ["Marge par acte", <b key="m" className={tarif - total >= 0 ? "text-ok" : "text-danger"}>{fcfa(tarif - total)}</b>], ["Effet sur un an", fcfa((tarif - total) * vol * 12)], ["Tarif d'équilibre", fcfa(total)]]} />
          <div className="mt-3"><Progress value={Math.min(100, (tarif / total) * 100)} tone={tarif >= total ? "ok" : "danger"} /><p className="mt-1 text-xs text-muted">Taux de couverture du coût : {Math.round((tarif / total) * 100)} %</p></div>
        </Panel>
        <Panel title="Résultat par service (M FCFA, ce trimestre)" className="xl:col-span-2"><HBars items={[{ label: "Imagerie", value: 64 }, { label: "Laboratoire", value: 51 }, { label: "Chirurgie", value: 22 }, { label: "Médecine interne", value: 8 }, { label: "Pédiatrie", value: -14, tone: "danger" }, { label: "Maternité", value: -31, tone: "danger" }, { label: "Urgences", value: -46, tone: "danger" }]} unit=" M" /><p className="mt-2 text-xs text-muted">Les services déficitaires portent les politiques de gratuité : ce n&apos;est pas un défaut de gestion, c&apos;est un coût public à compenser.</p></Panel>
      </div>
    </>
  );
}

/* ================================================================ Restauration */
export function Restauration() {
  const { toast, patients } = useDemo();
  const [tab, setTab] = useState("commandes");
  const [st, setSt] = useState<Record<string, string>>({ "Médecine interne": "Livré", Cardiologie: "Livré", Pédiatrie: "En préparation", "Gynéco-obstétrique": "En préparation", "Chirurgie générale": "Commandé", Néphrologie: "Commandé" });
  const cmd = [["Médecine interne", 38, 9, 7, 2], ["Cardiologie", 11, 4, 12, 0], ["Pédiatrie", 44, 0, 0, 6], ["Gynéco-obstétrique", 52, 3, 4, 0], ["Chirurgie générale", 29, 2, 3, 5], ["Néphrologie", 6, 2, 8, 0]] as const;
  const FL = ["Commandé", "En préparation", "Livré"];
  const allerg = patients.filter((p) => p.allergies.some((a) => ["Arachide", "Fruits de mer", "Lait", "Gluten", "Œuf"].includes(a))).slice(0, 5);
  return (
    <>
      <ModuleHead id="restauration" />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi label="Repas du déjeuner" value={cmd.reduce((a, r) => a + r[1] + r[2] + r[3] + r[4], 0)} />
        <Kpi label="Régimes spéciaux" value={cmd.reduce((a, r) => a + r[2] + r[3] + r[4], 0)} />
        <Kpi label="Gaspillage estimé" value="8 %" delta="−5 points" tone="ok" />
        <Kpi label="Coût moyen d'un repas" value="1 450 FCFA" />
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "commandes", label: "Commandes du jour" }, { id: "menus", label: "Menus de la semaine" }, { id: "allergies", label: "Allergies alimentaires", count: allerg.length }, { id: "gaspillage", label: "Gaspillage" }]} />
      <div className="mt-5">
        {tab === "commandes" && <Panel pad={false} title="Déjeuner — calculé à partir des régimes prescrits dans les dossiers"><Table rows={cmd.map((r) => ({ id: r[0], s: r[0], n: r[1], d: r[2], ss: r[3], m: r[4] }))} cols={[{ key: "s", label: "Service", render: (x) => <b>{x.s}</b> }, { key: "n", label: "Normal", align: "right" }, { key: "d", label: "Diabétique", align: "right" }, { key: "ss", label: "Sans sel", align: "right" }, { key: "m", label: "Mixé", align: "right" }, { key: "st", label: "Statut", render: (x) => <Status s={st[x.s]} /> }, { key: "a", label: "", render: (x) => FL.indexOf(st[x.s]) < 2 ? <Btn sm v="soft" onClick={() => { const n = FL[FL.indexOf(st[x.s]) + 1]; setSt({ ...st, [x.s]: n }); toast(`${x.s} : ${n}`); }}>→ {FL[FL.indexOf(st[x.s]) + 1]}</Btn> : null }]} /></Panel>}
        {tab === "menus" && <Panel pad={false}><Table rows={rows([["Lundi", "Thiéboudienne", "Poisson braisé, légumes", "Poisson vapeur, riz blanc"], ["Mardi", "Yassa poulet", "Poulet grillé, haricots verts", "Poulet sans sel, pommes de terre"], ["Mercredi", "Mafé", "Ragoût de légumes", "Légumes vapeur, couscous"], ["Jeudi", "Soupou kandja", "Soupe de légumes", "Soupe sans sel"], ["Vendredi", "Thiéboudienne", "Poisson grillé, riz complet", "Poisson vapeur"]], ["j", "n", "d", "s"])} cols={[{ key: "j", label: "Jour", render: (x) => <b>{x.j}</b> }, { key: "n", label: "Normal" }, { key: "d", label: "Diabétique" }, { key: "s", label: "Sans sel" }]} /></Panel>}
        {tab === "allergies" && <Panel title="Patients avec allergie alimentaire (alerte transmise à la cuisine)">{allerg.length ? <ul className="flex flex-col gap-2 text-sm">{allerg.map((p) => <li key={p.id} className="flex justify-between rounded-lg bg-danger-soft px-3 py-2 text-danger"><b>{fullName(p)}</b><span>⚠ {p.allergies.join(", ")}</span></li>)}</ul> : <p className="text-sm text-muted">Aucune allergie alimentaire chez les patients hospitalisés.</p>}<p className="mt-3 text-xs text-muted">Le plateau porte une étiquette rouge avec le nom du patient et l&apos;aliment interdit.</p></Panel>}
        {tab === "gaspillage" && <Panel title="Repas non consommés (%)"><Bars values={[14, 13, 13, 12, 12, 11, 11, 10, 9, 9, 8, 8]} labels={MONTHS} highlightLast /></Panel>}
      </div>
    </>
  );
}

/* ================================================================ Bâtiments et énergie */
export function Batiments() {
  const { toast } = useDemo();
  const [tab, setTab] = useState("travaux");
  const [o2, setO2] = useState(34);
  const [items, setItems] = useState([["TR-551", "Bloc 2", "Climatisation", "Température à 27 °C", "En cours"], ["TR-552", "Pédiatrie, salle 4", "Plomberie", "Fuite sous le lavabo", "Planifiée"], ["TR-553", "Urgences", "Électricité", "Prises hors service box 3", "Demande"], ["TR-554", "Parking", "Voirie", "Éclairage", "Demande"], ["TR-549", "Maternité", "Fluides médicaux", "Prise d'oxygène murale", "Terminé"]].map((r) => ({ id: r[0], lieu: r[1], corps: r[2], objet: r[3], step: r[4] })));
  const FLT = ["Demande", "Planifiée", "En cours", "Terminé"];
  return (
    <>
      <ModuleHead id="batiments" />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi label="Demandes de travaux ouvertes" value={items.filter((x) => x.step !== "Terminé").length} />
        <Kpi label="Électricité produite par le solaire" value="23 %" delta="+9 points" tone="ok" />
        <Kpi label="Autonomie des groupes électrogènes" value="31 h" hint="gasoil en cuve" />
        <Kpi label="Réserve d'oxygène" value={`${o2} %`} tone={o2 < 30 ? "danger" : o2 < 40 ? "warn" : "ok"} />
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "travaux", label: "Travaux" }, { id: "energie", label: "Énergie" }, { id: "fluides", label: "Fluides médicaux" }]} />
      <div className="mt-5 overflow-x-auto">
        {tab === "travaux" && <Kanban cols={FLT} items={items} colOf={(x) => x.step} onMove={(x, to) => { setItems(items.map((y) => (y.id === x.id ? { ...y, step: to } : y))); toast(`${x.id} : ${to}`); }} render={(x) => <><b className="font-mono text-xs">{x.id}</b><div>{x.objet}</div><div className="text-xs text-muted">{x.lieu} · {x.corps}</div></>} />}
        {tab === "energie" && <div className="grid gap-6 xl:grid-cols-2"><Panel title="Consommation d'électricité (MWh)"><Lines labels={MONTHS} series={[{ name: "Réseau", values: [212, 204, 218, 236, 251, 262, 255, 248, 240, 231, 220, 214] }, { name: "Solaire", values: [41, 44, 52, 58, 61, 60, 55, 52, 56, 60, 62, 64] }]} /></Panel><Panel title="Coupures du réseau ce mois"><KV items={[["Nombre de coupures", "6"], ["Durée cumulée", "11 h 40"], ["Bascule sur groupe", "automatique en 8 s"], ["Services prioritaires secourus", "Bloc, réanimation, néonatologie, laboratoire"]]} /></Panel></div>}
        {tab === "fluides" && <div className="grid gap-6 xl:grid-cols-2"><Panel title="Cuve d'oxygène liquide"><div className="flex items-end gap-6"><div className="relative h-56 w-24 overflow-hidden rounded-2xl border-2 border-line bg-bg"><div className={cx("absolute inset-x-0 bottom-0 transition-all", o2 < 30 ? "bg-danger" : o2 < 40 ? "bg-warn" : "bg-info")} style={{ height: `${o2}%` }} /><div className="absolute inset-0 grid place-items-center text-xl font-black">{o2} %</div></div><div className="text-sm"><p>Consommation : 4 % par jour.</p><p>Autonomie : <b>{Math.round(o2 / 4)} jours</b>.</p><p className="mt-2 text-muted">Commande automatique en dessous de 35 %.</p><div className="mt-3 flex gap-2"><Btn sm v="secondary" onClick={() => setO2(Math.max(0, o2 - 6))}>Simuler une journée</Btn><Btn sm onClick={() => { setO2(92); toast("Livraison d'oxygène réceptionnée"); }}>Livraison</Btn></div></div></div></Panel><Panel title="Réseau de fluides"><KV items={[["Pression oxygène (bloc)", "4,2 bars — normale"], ["Vide médical", "−0,7 bar — normal"], ["Air médical", "4,0 bars — normal"], ["Bouteilles de secours", "38 pleines"]]} /></Panel></div>}
      </div>
    </>
  );
}

/* ================================================================ Hygiène */
export function Hygiene() {
  const { toast } = useDemo();
  const [tab, setTab] = useState("bmr");
  const [iso, setIso] = useState([["Chambre R4", "Klebsiella BLSE", "Contact", "Réanimation", "J6"], ["Chambre N2", "Klebsiella BLSE", "Contact", "Néonatologie", "J3"], ["Chambre 12", "SARM", "Contact", "Chirurgie", "J9"], ["Chambre 7", "Tuberculose (suspicion)", "Air", "Maladies infectieuses", "J2"]].map((r) => ({ id: r[0], ch: r[0], germe: r[1], type: r[2], svc: r[3], j: r[4], ok: true })));
  return (
    <>
      <ModuleHead id="hygiene" />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi label="Infections associées aux soins" value="3,1 %" hint="objectif < 5 %" tone="ok" />
        <Kpi label="Patients en isolement" value={iso.length} tone="warn" />
        <Kpi label="Observance de l'hygiène des mains" value="74 %" hint="objectif 80 %" tone="warn" />
        <Kpi label="Déchets infectieux traités sur site" value="100 %" tone="ok" />
      </div>
      <div className="mb-5 rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger"><b>Alerte du comité d&apos;hygiène :</b> 2 Klebsiella BLSE en 10 jours (réanimation et néonatologie). Enquête ouverte, dépistage des patients contacts lancé.</div>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "bmr", label: "Isolements", count: iso.length }, { id: "ias", label: "Surveillance des infections" }, { id: "mains", label: "Hygiène des mains" }, { id: "dechets", label: "Déchets de soins" }]} />
      <div className="mt-5">
        {tab === "bmr" && <Panel pad={false}><Table rows={iso} cols={[{ key: "ch", label: "Chambre", render: (x) => <b>{x.ch}</b> }, { key: "germe", label: "Germe" }, { key: "type", label: "Précautions", render: (x) => <Badge tone={x.type === "Air" ? "danger" : "warn"}>{x.type}</Badge> }, { key: "svc", label: "Service" }, { key: "j", label: "Depuis" }, { key: "a", label: "", render: (x) => <Btn sm v="soft" onClick={() => { setIso(iso.filter((y) => y.id !== x.id)); toast("Isolement levé après 3 prélèvements négatifs : bionettoyage de la chambre programmé"); }}>Lever l&apos;isolement</Btn> }]} /></Panel>}
        {tab === "ias" && <div className="grid gap-6 xl:grid-cols-2"><Panel title="Taux d'infections associées aux soins (%)"><Lines labels={MONTHS} series={[{ name: "Taux", values: [5.4, 5.1, 4.9, 4.6, 4.4, 4.1, 3.9, 3.8, 3.6, 3.4, 3.2, 3.1] }]} refLine={{ value: 5, label: "seuil 5 %" }} /></Panel><Panel title="Par type d'infection (ce trimestre)"><HBars items={[{ label: "Infections du site opératoire", value: 14 }, { label: "Infections urinaires sur sonde", value: 11 }, { label: "Pneumopathies sous ventilation", value: 7 }, { label: "Bactériémies sur cathéter", value: 5 }, { label: "Septicémies néonatales", value: 4 }]} /></Panel></div>}
        {tab === "mains" && <Panel title="Observance par profession (audit d'observation)"><ul className="flex flex-col gap-4">{[["Infirmiers", 81], ["Sages-femmes", 79], ["Aides-soignants", 72], ["Médecins", 66], ["Étudiants", 70]].map(([l, v]) => <li key={l as string}><div className="flex justify-between text-sm"><b>{l}</b><span>{v} %</span></div><Progress value={v as number} tone={(v as number) >= 80 ? "ok" : "warn"} /></li>)}</ul></Panel>}
        {tab === "dechets" && <div className="grid gap-6 xl:grid-cols-2"><Panel title="Déchets de la semaine (kg)"><HBars items={[{ label: "Déchets infectieux", value: 1240 }, { label: "Piquants et tranchants", value: 180 }, { label: "Déchets ménagers", value: 3900 }, { label: "Produits chimiques", value: 35 }]} unit=" kg" /></Panel><Panel title="Filières"><KV items={[["Déchets infectieux", "Banaliseur sur site, quotidien"], ["Piquants et tranchants", "Incinérateur agréé"], ["Produits chimiques", "Prestataire agréé, mensuel"], ["Bordereaux de suivi", "Archivés électroniquement"]]} /></Panel></div>}
      </div>
    </>
  );
}

/* ================================================================ Formation */
export function Formation() {
  const { toast } = useDemo();
  const [tab, setTab] = useState("sessions");
  const [sessions, setSessions] = useState([["Prise en main de Gravity Santé — médecins", "Logiciel", "18/11", 24, 25], ["Gestes d'urgence", "Urgence", "21/11", 30, 30], ["Hygiène des mains et précautions", "Hygiène", "25/11", 41, 60], ["Réanimation néonatale", "Maternité", "02/12", 12, 16], ["Facturation et tiers payant", "Logiciel", "04/12", 18, 20]].map((r, i) => ({ id: String(i), s: r[0] as string, t: r[1] as string, d: r[2] as string, n: r[3] as number, max: r[4] as number })));
  const ELEARN = [["Dossier patient informatisé", 92], ["Prescription électronique", 84], ["Circuit du médicament au lit", 61], ["Confidentialité et protection des données", 77], ["Caisse et paiement mobile", 95]] as const;
  return (
    <>
      <ModuleHead id="formation" />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi label="Agents formés en 2026" value="684" />
        <Kpi label="Utilisateurs formés au logiciel" value="92 %" tone="ok" />
        <Kpi label="Budget formation consommé" value="64 %" hint="38 M FCFA sur 59 M" />
        <Kpi label="Certificats expirant sous 60 jours" value="31" tone="warn" />
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "sessions", label: "Sessions", count: sessions.length }, { id: "elearning", label: "Formation en ligne" }, { id: "habilitations", label: "Habilitations" }]} />
      <div className="mt-5">
        {tab === "sessions" && <Panel pad={false}><Table rows={sessions} cols={[{ key: "s", label: "Session", render: (x) => <b>{x.s}</b> }, { key: "t", label: "Thème" }, { key: "d", label: "Date" }, { key: "n", label: "Inscrits", render: (x) => <div className="w-32"><div className="text-xs">{x.n} / {x.max}</div><Progress value={(x.n / x.max) * 100} tone={x.n >= x.max ? "warn" : "ok"} /></div> }, { key: "a", label: "", render: (x) => x.n < x.max ? <Btn sm v="soft" onClick={() => { setSessions(sessions.map((y) => (y.id === x.id ? { ...y, n: y.n + 1 } : y))); toast("Inscription confirmée, convocation envoyée par SMS"); }}>Inscrire un agent</Btn> : <Badge>complet</Badge> }]} /></Panel>}
        {tab === "elearning" && <Panel title="Modules de formation en ligne (taux de réussite)"><ul className="flex flex-col gap-4">{ELEARN.map(([l, v]) => <li key={l}><div className="flex justify-between text-sm"><b>{l}</b><span>{v} %</span></div><Progress value={v} tone={v >= 80 ? "ok" : "warn"} /></li>)}</ul><p className="mt-3 text-xs text-muted">Vidéos courtes en français et en wolof, utilisables sur téléphone, avec un quiz validant.</p></Panel>}
        {tab === "habilitations" && <Panel pad={false}><Table rows={rows([["Ousmane FAYE", "Réanimation avancée", "02/12/2026", "Stock bas"], ["Mariama BA", "Réanimation néonatale", "30/11/2026", "Stock bas"], ["Dr Babacar SALL", "Radioprotection", "15/01/2027", "Disponible"], ["Khady DIOUF", "Gestes d'urgence", "10/06/2027", "Disponible"]], ["a", "c", "e", "s"])} cols={[{ key: "a", label: "Agent", render: (x) => <b>{x.a}</b> }, { key: "c", label: "Certificat" }, { key: "e", label: "Expire le" }, { key: "s", label: "", render: (x) => <Badge tone={x.s === "Stock bas" ? "warn" : "ok"}>{x.s === "Stock bas" ? "à renouveler" : "valide"}</Badge> }]} /></Panel>}
      </div>
    </>
  );
}

/* ================================================================ Recherche */
export function Recherche() {
  const { patients, toast } = useDemo();
  const [tab, setTab] = useState("etudes");
  const [sel, setSel] = useState<string | null>(null);
  const [incl, setIncl] = useState<string[]>([]);
  const studies = [["Hydroxyurée chez les patients drépanocytaires", "Hématologie", "Pr Fatou Diagne", 212, 300], ["Paludisme grave : prise en charge précoce", "Infectiologie", "Pr Moussa Seydi", 386, 400], ["Hypertension non contrôlée en milieu urbain", "Cardiologie", "Dr Aliou Ndiaye", 540, 500], ["Mortalité néonatale : facteurs évitables", "Néonatologie", "Dr Ndèye Sow", 148, 250]].map((r, i) => ({ id: String(i), t: r[0] as string, d: r[1] as string, inv: r[2] as string, n: r[3] as number, target: r[4] as number }));
  const st = studies.find((x) => x.id === sel);
  const elig = sel === "0" ? patients.filter((p) => p.conditions.includes("Drépanocytose")) : sel === "2" ? patients.filter((p) => p.conditions.includes("Hypertension artérielle") && p.age >= 18) : patients.filter((p) => p.age < 1);
  return (
    <>
      <ModuleHead id="recherche" />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi label="Études en cours" value="14" />
        <Kpi label="Patients inclus" value={(1286 + incl.length).toLocaleString("fr-FR")} />
        <Kpi label="Publications 2026" value="23" />
        <Kpi label="Avis du comité d'éthique" value="100 %" tone="ok" />
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "etudes", label: "Études" }, { id: "ethique", label: "Comité d'éthique" }, { id: "publications", label: "Publications" }]} />
      <div className="mt-5">
        {tab === "etudes" && <Panel pad={false}><Table rows={studies} onRow={(x) => setSel(x.id)} cols={[{ key: "t", label: "Étude", render: (x) => <b>{x.t}</b> }, { key: "d", label: "Domaine" }, { key: "inv", label: "Investigateur" }, { key: "n", label: "Inclusions", render: (x) => <div className="w-36"><div className="text-xs">{x.n} / {x.target}</div><Progress value={Math.min(100, (x.n / x.target) * 100)} tone={x.n >= x.target ? "ok" : "primary"} /></div> }]} /></Panel>}
        {tab === "ethique" && <Panel pad={false}><Table rows={rows([["Dépistage du cancer du col par IVA", "02/11", "En attente", "En cours"], ["Hydroxyurée — amendement 2", "15/10", "Favorable", "Terminé"], ["Santé mentale des soignants", "28/09", "Favorable sous réserve", "Terminé"]], ["p", "d", "a", "s"])} cols={[{ key: "p", label: "Protocole", render: (x) => <b>{x.p}</b> }, { key: "d", label: "Dépôt" }, { key: "a", label: "Avis" }, { key: "s", label: "Statut", render: (x) => <Status s={x.s} /> }]} /></Panel>}
        {tab === "publications" && <Panel title="Publications de l'établissement"><Bars values={[9, 12, 14, 17, 19, 23]} labels={["2021", "2022", "2023", "2024", "2025", "2026"]} highlightLast /></Panel>}
      </div>
      <Drawer wide open={!!st} onClose={() => setSel(null)} title={st?.t ?? ""}>
        {st && <><KV items={[["Investigateur principal", st.inv], ["Inclusions", `${st.n} / ${st.target}`], ["Avis éthique", "Favorable"]]} />
          <h4 className="mb-2 mt-5 font-bold">Patients éligibles repérés dans les dossiers ({elig.length})</h4>
          <p className="mb-2 text-xs text-muted">Liste visible uniquement par l&apos;équipe de recherche autorisée. L&apos;inclusion exige le consentement du patient.</p>
          <ul className="flex flex-col gap-1.5">{elig.slice(0, 8).map((p) => <li key={p.id} className="flex items-center justify-between rounded-lg border border-line px-3 py-2 text-sm"><span><b>{fullName(p)}</b> · {p.age} ans</span>{incl.includes(p.id) ? <Badge tone="ok">✓ inclus, consentement signé</Badge> : <Btn sm onClick={() => { setIncl([...incl, p.id]); toast("Consentement électronique signé sur tablette, patient inclus"); }}>Recueillir le consentement</Btn>}</li>)}{elig.length === 0 && <li className="text-sm text-muted">Aucun patient éligible dans la démonstration.</li>}</ul></>}
      </Drawer>
    </>
  );
}

/* ================================================================ Enseignement */
export function Enseignement() {
  const { toast } = useDemo();
  const [tab, setTab] = useState("contreseing");
  const [queue, setQueue] = useState([["Aïda Ndoye (interne)", "Ordonnance : ceftriaxone 1 g IV, 7 jours", "Médecine", "il y a 20 min"], ["Lamine Sarr (DES chirurgie)", "Compte rendu opératoire — cure de hernie", "Chirurgie", "il y a 1 h"], ["Assane Kébé (5e année)", "Observation d'entrée — pneumopathie", "Pédiatrie", "il y a 2 h"]].map((r, i) => ({ id: String(i), who: r[0], what: r[1], svc: r[2], t: r[3] })));
  const [eval_, setEval] = useState<string | null>(null);
  return (
    <>
      <ModuleHead id="enseignement" />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi label="Étudiants en stage" value="214" />
        <Kpi label="Écrits à contresigner" value={queue.length} tone={queue.length ? "warn" : "ok"} />
        <Kpi label="Évaluations de stage remplies" value="92 %" tone="ok" />
        <Kpi label="Facultés et écoles partenaires" value="4" />
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "contreseing", label: "À contresigner", count: queue.length }, { id: "carnet", label: "Carnet de stage" }, { id: "stagiaires", label: "Stagiaires" }]} />
      <div className="mt-5">
        {tab === "contreseing" && <Panel pad={false} title="Les écrits des étudiants ne sont valides qu'après validation du tuteur"><Table rows={queue} empty="Rien à contresigner." cols={[{ key: "who", label: "Étudiant", render: (x) => <b>{x.who}</b> }, { key: "what", label: "Document" }, { key: "svc", label: "Service" }, { key: "t", label: "Rédigé" }, { key: "a", label: "", render: (x) => <span className="flex gap-1"><Btn sm onClick={() => { setQueue(queue.filter((y) => y.id !== x.id)); toast("Contresigné : le document devient valide"); }}>Valider</Btn><Btn sm v="ghost" onClick={() => { setQueue(queue.filter((y) => y.id !== x.id)); toast("Renvoyé à l'étudiant avec un commentaire", "warn"); }}>Corriger</Btn></span> }]} /></Panel>}
        {tab === "carnet" && <div className="grid gap-6 xl:grid-cols-2"><Panel title="Carnet de stage — Aïda Ndoye, interne en médecine"><ul className="flex flex-col gap-3">{[["Observations d'entrée", 18, 20], ["Ponctions lombaires", 3, 5], ["Lectures d'ECG", 24, 20], ["Gardes", 6, 8], ["Présentations en staff", 2, 4]].map(([l, v, o]) => <li key={l as string}><div className="flex justify-between text-sm"><b>{l}</b><span>{v} / {o}</span></div><Progress value={Math.min(100, ((v as number) / (o as number)) * 100)} tone={(v as number) >= (o as number) ? "ok" : "primary"} /></li>)}</ul></Panel><Panel title="Évaluation de fin de stage">{eval_ ? <p className="text-sm text-ok">✓ Évaluation « {eval_} » enregistrée et transmise à la faculté.</p> : <div className="flex flex-wrap gap-2">{["Très satisfaisant", "Satisfaisant", "À améliorer"].map((x) => <Btn key={x} v="secondary" onClick={() => setEval(x)}>{x}</Btn>)}</div>}</Panel></div>}
        {tab === "stagiaires" && <Panel pad={false}><Table rows={rows([["Aïda Ndoye", "Interne, 2e année", "Médecine", "Dr Cheikh Fall", "En stage"], ["Lamine Sarr", "DES de chirurgie", "Chirurgie", "Pr Ousmane Ka", "En stage"], ["Rokhaya Diop", "École de sages-femmes", "Maternité", "Mariama Ba", "En stage"], ["Assane Kébé", "Étudiant en 5e année", "Pédiatrie", "Dr Aliou Camara", "Évaluation"], ["Bineta Gaye", "École d'infirmiers (ENDSS)", "Urgences", "Khady Diouf", "En stage"]], ["n", "niv", "s", "t", "st"])} cols={[{ key: "n", label: "Étudiant", render: (x) => <b>{x.n}</b> }, { key: "niv", label: "Niveau" }, { key: "s", label: "Service" }, { key: "t", label: "Tuteur" }, { key: "st", label: "Statut", render: (x) => <Status s={x.st} /> }]} /></Panel>}
      </div>
    </>
  );
}
export const _d3 = [Modal, Textarea];
