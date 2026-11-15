"use client";
import { useMemo, useState } from "react";
import { SERVICES, STAFF, int, pick, rng, type ServiceId } from "../data";
import { ModuleHead } from "../shell";
import { fcfa, useDemo } from "../store";
import { Badge, Bars, Btn, Drawer, HBars, KV, Kpi, Modal, Panel, Progress, Select, Status, Table, Tabs, cx } from "../ui";
import { printDoc } from "./finance";

/* ------------------------------------------------------------ agents */
type Agent = { id: string; name: string; fonction: string; service: ServiceId | "admin"; serviceName: string; statut: string; grade: string; echelon: number; age: number; sex: "F" | "M"; entree: number; conges: number; situation: string; ordre?: string; base: number; gardes: number; phone: string };
const ADMIN = ["Directrice", "Directeur administratif et financier", "Agent comptable", "Responsable des ressources humaines", "Contrôleur de gestion", "Ingénieur biomédical", "Responsable informatique", "Caissière", "Caissier", "Agent d'accueil", "Secrétaire médicale", "Gestionnaire des achats"];
const AGENTS: Agent[] = (() => {
  const r = rng(33);
  const out: Agent[] = STAFF.map((s) => {
    const med = s.role === "Médecin";
    const age = int(26, 62, r);
    const statut = r() < 0.62 ? "Fonctionnaire" : "Contractuel";
    const base = med ? int(650, 1100, r) * 1000 : s.role.startsWith("Infirm") || s.role === "Sage-femme" ? int(320, 520, r) * 1000 : int(180, 290, r) * 1000;
    return { id: s.id, name: s.name, fonction: s.role, service: s.service, serviceName: SERVICES.find((x) => x.id === s.service)!.name, statut, grade: med ? pick(["Médecin spécialiste", "Médecin généraliste", "Maître-assistant", "Professeur agrégé"], r) : s.role === "Aide-soignant·e" ? "Agent sanitaire" : pick(["Infirmier d'État", "Infirmier principal", "Sage-femme d'État"], r), echelon: int(1, 10, r), age, sex: s.name.match(/^(Dr )?(Aminata|Fatou|Awa|Mariama|Khady|Ndèye|Coumba|Aïssatou|Bineta|Astou|Rokhaya|Seynabou|Adja|Yacine|Dieynaba|Mame Diarra|Sokhna|Oumy|Ramatoulaye|Fama|Maimouna|Penda|Nafissatou|Khadidiatou)/) ? "F" : "M", entree: 2026 - int(1, Math.max(2, age - 24), r), conges: int(0, 30, r), situation: pick(["En poste", "En poste", "En poste", "En poste", "En poste", "Congé", "Formation", "Maladie", "Mission"], r), ordre: med ? `${int(1, 28, r)}/${pick(["12/2026", "03/2027", "09/2027", "11/2026"], r)}` : undefined, base, gardes: med || s.role !== "Aide-soignant·e" ? int(2, 9, r) : int(0, 4, r), phone: s.phone };
  });
  ADMIN.forEach((f, i) => { const age = int(30, 60, r); out.push({ id: `A${String(i + 1).padStart(3, "0")}`, name: `${pick(["Aïssatou", "Mamadou", "Fatou", "Ibou", "Ndèye", "Cheikh", "Mariama", "Abdou", "Awa", "Moussa", "Khady", "Lamine"], r)} ${pick(["SOW", "NDOYE", "BA", "SECK", "DIALLO", "FALL", "MBAYE", "NIANG", "SARR", "DIOUF"], r)}`, fonction: f, service: "admin", serviceName: "Administration", statut: r() < 0.5 ? "Fonctionnaire" : "Contractuel", grade: "Administrateur", echelon: int(1, 10, r), age, sex: r() < 0.5 ? "F" : "M", entree: 2026 - int(1, age - 24, r), conges: int(0, 30, r), situation: "En poste", base: int(250, 900, r) * 1000, gardes: 0, phone: `77 ${int(100, 999, r)} ${int(10, 99, r)} ${int(10, 99, r)}` }); });
  return out;
})();

export function Personnel() {
  const { toast } = useDemo();
  const [tab, setTab] = useState("annuaire");
  const [sel, setSel] = useState<string | null>(null);
  const [leaves, setLeaves] = useState([
    { id: "1", agent: AGENTS[3].name, type: "Congé annuel", du: "01/12", au: "21/12", jours: 15, statut: "Demande" },
    { id: "2", agent: AGENTS[11].name, type: "Congé de maternité", du: "20/11", au: "11/03", jours: 98, statut: "Validée" },
    { id: "3", agent: AGENTS[25].name, type: "Autorisation d'absence", du: "18/11", au: "18/11", jours: 1, statut: "Demande" },
    { id: "4", agent: AGENTS[40].name, type: "Congé annuel", du: "22/12", au: "05/01", jours: 10, statut: "Demande" },
  ]);
  const a = AGENTS.find((x) => x.id === sel);
  const buckets = ["moins de 30 ans", "30 à 39 ans", "40 à 49 ans", "50 à 59 ans", "60 ans et plus"];
  const bk = (age: number) => (age < 30 ? 0 : age < 40 ? 1 : age < 50 ? 2 : age < 60 ? 3 : 4);
  const retraite = AGENTS.filter((x) => x.age >= 59);
  const ordre = AGENTS.filter((x) => x.ordre && (x.ordre.endsWith("11/2026") || x.ordre.endsWith("12/2026")));
  return (
    <>
      <ModuleHead id="personnel" />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-5">
        <Kpi label="Agents" value={AGENTS.length} hint="dans la démonstration (1 146 dans l'hôpital)" />
        <Kpi label="Médecins" value={AGENTS.filter((x) => x.fonction === "Médecin").length} />
        <Kpi label="Absents aujourd'hui" value={AGENTS.filter((x) => x.situation !== "En poste").length} tone="warn" />
        <Kpi label="Départs à la retraite sous 12 mois" value={retraite.length} tone="warn" />
        <Kpi label="Inscriptions à l'Ordre à renouveler" value={ordre.length} tone="danger" />
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "annuaire", label: "Annuaire", count: AGENTS.length }, { id: "conges", label: "Congés et absences", count: leaves.filter((x) => x.statut === "Demande").length }, { id: "pyramide", label: "Pyramide des âges" }, { id: "alertes", label: "Alertes RH", count: retraite.length + ordre.length }]} />
      <div className="mt-5">
        {tab === "annuaire" && <Panel pad={false}><Table rows={AGENTS} onRow={(x) => setSel(x.id)} pageSize={12} search={(x) => `${x.name} ${x.fonction} ${x.serviceName} ${x.phone}`} filters={[{ label: "Service", options: [...SERVICES.map((s) => s.name), "Administration"], get: (x) => x.serviceName }, { label: "Fonction", options: Array.from(new Set(AGENTS.map((x) => x.fonction))), get: (x) => x.fonction }, { label: "Situation", options: ["En poste", "Congé", "Formation", "Maladie", "Mission"], get: (x) => x.situation }]}
          cols={[{ key: "id", label: "Matricule", render: (x) => <span className="font-mono text-xs">{x.id}</span> }, { key: "name", label: "Nom", render: (x) => <b>{x.name}</b> }, { key: "fonction", label: "Fonction" }, { key: "serviceName", label: "Service" }, { key: "statut", label: "Statut" }, { key: "age", label: "Âge", align: "right" }, { key: "situation", label: "Situation", render: (x) => <Status s={x.situation} /> }]} /></Panel>}
        {tab === "conges" && <Panel pad={false}><Table rows={leaves} cols={[{ key: "agent", label: "Agent", render: (x) => <b>{x.agent}</b> }, { key: "type", label: "Type" }, { key: "du", label: "Du" }, { key: "au", label: "Au" }, { key: "jours", label: "Jours", align: "right" }, { key: "statut", label: "Statut", render: (x) => <Status s={x.statut} /> }, { key: "a", label: "", render: (x) => x.statut === "Demande" ? <span className="flex gap-1"><Btn sm onClick={() => { setLeaves(leaves.map((y) => (y.id === x.id ? { ...y, statut: "Validée" } : y))); toast("Congé validé : planning mis à jour, agent prévenu par SMS"); }}>Valider</Btn><Btn sm v="ghost" onClick={() => { setLeaves(leaves.map((y) => (y.id === x.id ? { ...y, statut: "Rejetée" } : y))); toast("Demande refusée avec motif", "warn"); }}>Refuser</Btn></span> : null }]} /></Panel>}
        {tab === "pyramide" && <div className="grid gap-6 xl:grid-cols-2"><Panel title="Femmes"><HBars items={buckets.map((b, k) => ({ label: b, value: AGENTS.filter((x) => x.sex === "F" && bk(x.age) === k).length }))} /></Panel><Panel title="Hommes"><HBars items={buckets.map((b, k) => ({ label: b, value: AGENTS.filter((x) => x.sex === "M" && bk(x.age) === k).length }))} /></Panel><Panel title="Effectifs par service" className="xl:col-span-2"><Bars values={SERVICES.map((s) => AGENTS.filter((x) => x.service === s.id).length)} labels={SERVICES.map((s) => s.name.split(" ")[0])} /></Panel></div>}
        {tab === "alertes" && <div className="grid gap-6 xl:grid-cols-2"><Panel title="Départs à la retraite dans les 12 mois" pad={false}><ul className="divide-y divide-line">{retraite.map((x) => <li key={x.id} className="flex justify-between px-4 py-2.5 text-sm"><span><b>{x.name}</b><br /><span className="text-xs text-muted">{x.fonction} · {x.serviceName}</span></span><Badge tone="warn">{x.age} ans</Badge></li>)}</ul></Panel><Panel title="Inscription à l'Ordre à renouveler" pad={false}><ul className="divide-y divide-line">{ordre.map((x) => <li key={x.id} className="flex justify-between px-4 py-2.5 text-sm"><span><b>{x.name}</b><br /><span className="text-xs text-muted">{x.serviceName}</span></span><Badge tone="danger">expire le {x.ordre}</Badge></li>)}</ul></Panel></div>}
      </div>
      <Drawer open={!!a} onClose={() => setSel(null)} title={a?.name ?? ""}>
        {a && <><KV items={[["Matricule", a.id], ["Fonction", a.fonction], ["Grade", `${a.grade}, échelon ${a.echelon}`], ["Service", a.serviceName], ["Statut", a.statut], ["Âge", `${a.age} ans`], ["Dans l'hôpital depuis", String(a.entree)], ["Téléphone", a.phone], ["Solde de congés", `${a.conges} jours`], ["Situation", <Status key="s" s={a.situation} />], ...(a.ordre ? [["Inscription à l'Ordre", `valable jusqu'au ${a.ordre}`] as [string, string]] : [])]} />
          <h4 className="mb-2 mt-5 font-bold">Carrière</h4><ol className="relative ml-2 border-l-2 border-line">{[[String(a.entree), `Recrutement — ${a.fonction}`], [String(Math.min(2025, a.entree + 3)), "Titularisation"], [String(Math.min(2026, a.entree + 6)), `Avancement à l'échelon ${a.echelon}`]].map(([d, w]) => <li key={w} className="mb-3 ml-4 text-sm"><span className="absolute -left-[6px] mt-1.5 h-2.5 w-2.5 rounded-full bg-primary" /><div className="text-xs text-muted">{d}</div>{w}</li>)}</ol></>}
      </Drawer>
    </>
  );
}

/* ------------------------------------------------------------ Plannings */
const CODES = ["M", "S", "N", "R", "G"] as const;
const CLABEL: Record<string, string> = { M: "Matin 7h-15h", S: "Soir 15h-23h", N: "Nuit 23h-7h", R: "Repos", G: "Garde 24 h" };
const CCOLOR: Record<string, string> = { M: "bg-info-soft text-info", S: "bg-warn-soft text-warn", N: "bg-[#1f2b4a] text-white", R: "bg-bg text-muted", G: "bg-danger-soft text-danger" };
const DAYS = ["Lun 16", "Mar 17", "Mer 18", "Jeu 19", "Ven 20", "Sam 21", "Dim 22"];
export function Plannings() {
  const { toast } = useDemo();
  const [svc, setSvc] = useState<ServiceId>("med");
  const staff = AGENTS.filter((x) => x.service === svc && x.fonction !== "Médecin");
  const docs = AGENTS.filter((x) => x.service === svc && x.fonction === "Médecin");
  const initial = useMemo(() => { const g: Record<string, string[]> = {}; [...staff, ...docs].forEach((a, i) => { g[a.id] = DAYS.map((_, d) => (a.fonction === "Médecin" ? ((i + d) % 4 === 0 ? "G" : (i + d) % 4 === 1 ? "R" : "M") : (["M", "M", "S", "S", "N", "R", "R"] as const)[(i * 2 + d) % 7])); }); return g; }, [svc]); // eslint-disable-line react-hooks/exhaustive-deps
  const [grid, setGrid] = useState<Record<string, Record<string, string[]>>>({});
  const g = grid[svc] ?? initial;
  const [swaps, setSwaps] = useState([{ id: "1", de: staff[0]?.name ?? "", avec: staff[1]?.name ?? "", jour: "Sam 21", statut: "Demande" }, { id: "2", de: staff[2]?.name ?? "", avec: staff[3]?.name ?? "", jour: "Mer 18", statut: "Demande" }]);
  const cycle = (id: string, d: number) => { const cur = g[id][d]; const n = CODES[(CODES.indexOf(cur as (typeof CODES)[number]) + 1) % CODES.length]; setGrid({ ...grid, [svc]: { ...g, [id]: g[id].map((c, k) => (k === d ? n : c)) } }); };
  const conflict = (id: string, d: number) => d > 0 && (g[id][d - 1] === "N" || g[id][d - 1] === "G") && (g[id][d] === "M" || g[id][d] === "G");
  const need = { M: 2, S: 2, N: 1 };
  const nConf = [...staff, ...docs].reduce((a, x) => a + DAYS.filter((_, d) => conflict(x.id, d)).length, 0);
  return (
    <>
      <ModuleHead id="plannings" actions={<Btn onClick={() => toast(nConf ? "Publication bloquée : corrigez d'abord les repos de sécurité" : "Planning publié : chaque agent le reçoit sur son téléphone", nConf ? "warn" : "ok")}>Publier le planning</Btn>} />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi label="Postes couverts cette semaine" value="98,6 %" tone="ok" />
        <Kpi label="Repos de sécurité non respectés" value={nConf} tone={nConf ? "danger" : "ok"} hint="après une nuit ou une garde" />
        <Kpi label="Demandes d'échange" value={swaps.filter((x) => x.statut === "Demande").length} />
        <Kpi label="Heures supplémentaires prévues" value="312 h" />
      </div>
      <Panel title="Planning de la semaine du 16 au 22 novembre" sub="Cliquez sur une case pour changer le poste" actions={<Select value={svc} onChange={(e) => setSvc(e.target.value as ServiceId)} className="w-auto">{SERVICES.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>} pad={false}>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-bg/70 text-xs text-muted"><tr><th className="px-4 py-2 text-left">Agent</th>{DAYS.map((d) => <th key={d} className="px-1 py-2">{d}</th>)}</tr></thead>
            <tbody className="divide-y divide-line">
              {[...docs, ...staff].map((a) => <tr key={a.id}><td className="px-4 py-1.5"><b>{a.name}</b><div className="text-xs text-muted">{a.fonction}</div></td>{DAYS.map((d, k) => <td key={d} className="px-1 py-1 text-center"><button onClick={() => cycle(a.id, k)} title={CLABEL[g[a.id][k]]} className={cx("h-9 w-full min-w-10 rounded-md text-xs font-bold", CCOLOR[g[a.id][k]], conflict(a.id, k) && "ring-2 ring-danger")}>{g[a.id][k]}</button></td>)}</tr>)}
              {(["M", "S", "N"] as const).map((c) => <tr key={c} className="bg-bg/50"><td className="px-4 py-1.5 text-xs font-semibold">Soignants au poste {CLABEL[c]} (besoin {need[c]})</td>{DAYS.map((d, k) => { const n = staff.filter((a) => g[a.id][k] === c).length; return <td key={d} className="px-1 text-center"><span className={cx("rounded px-2 py-0.5 text-xs font-bold", n >= need[c] ? "bg-ok-soft text-ok" : "bg-danger-soft text-danger")}>{n}</span></td>; })}</tr>)}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap gap-2 border-t border-line px-4 py-3 text-xs">{CODES.map((c) => <span key={c} className={cx("rounded px-2 py-0.5 font-semibold", CCOLOR[c])}>{c} = {CLABEL[c]}</span>)}<span className="rounded px-2 py-0.5 ring-2 ring-danger">repos de sécurité non respecté</span></div>
      </Panel>
      <Panel title="Demandes d'échange de poste" className="mt-6" pad={false}><Table rows={swaps} cols={[{ key: "de", label: "Demandeur", render: (x) => <b>{x.de}</b> }, { key: "avec", label: "Échange avec" }, { key: "jour", label: "Jour" }, { key: "statut", label: "Statut", render: (x) => <Status s={x.statut} /> }, { key: "a", label: "", render: (x) => x.statut === "Demande" ? <Btn sm onClick={() => { setSwaps(swaps.map((y) => (y.id === x.id ? { ...y, statut: "Validée" } : y))); toast("Échange validé par le cadre de santé"); }}>Valider</Btn> : null }]} /></Panel>
    </>
  );
}

/* ------------------------------------------------------------ Paie */
const STEPS = ["Variables du mois", "Calcul", "Contrôles", "Validation", "Virements"];
function bulletin(a: Agent) {
  const logement = Math.round(a.base * 0.2 / 100) * 100;
  const sujetion = a.service === "admin" ? 0 : Math.round(a.base * 0.15 / 100) * 100;
  const garde = a.gardes * 15000;
  const motivation = 25000;
  const brut = a.base + logement + sujetion + garde + motivation;
  const retraite = Math.round(a.base * (a.statut === "Fonctionnaire" ? 0.12 : 0.056) / 100) * 100;
  const ir = Math.round(Math.max(0, (brut - retraite - 63000) * 0.12) / 100) * 100;
  const trimf = brut > 600000 ? 3000 : 1500;
  const net = brut - retraite - ir - trimf;
  return { lines: [["Salaire de base", a.base], ["Indemnité de logement", logement], ["Indemnité de sujétion", sujetion], [`Primes de garde (${a.gardes} gardes)`, garde], ["Prime de motivation", motivation]] as [string, number][], retenues: [[a.statut === "Fonctionnaire" ? "Retenue retraite (FNR)" : "Cotisation retraite (IPRES)", retraite], ["Impôt sur le revenu", ir], ["TRIMF", trimf]] as [string, number][], brut, net };
}
export function Paie() {
  const { toast } = useDemo();
  const [step, setStep] = useState(2);
  const [sel, setSel] = useState<string | null>(null);
  const [fixed, setFixed] = useState<string[]>([]);
  const a = AGENTS.find((x) => x.id === sel);
  const b = a ? bulletin(a) : null;
  const masse = AGENTS.reduce((s, x) => s + bulletin(x).brut, 0);
  const anomalies = [
    { id: "x1", agent: AGENTS[5], ctrl: "Primes de garde", detail: `${AGENTS[5].gardes + 3} gardes déclarées, ${AGENTS[5].gardes} au planning` },
    { id: "x2", agent: AGENTS[17], ctrl: "Agent en congé maladie depuis plus de 6 mois", detail: "Vérifier le maintien du plein traitement" },
    { id: "x3", agent: AGENTS[29], ctrl: "Compte bancaire en doublon", detail: `Même RIB que ${AGENTS[30].name}` },
    { id: "x4", agent: AGENTS[44], ctrl: "Avancement d'échelon non appliqué", detail: "Arrêté de juillet 2026" },
  ];
  return (
    <>
      <ModuleHead id="paie" />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi label="Masse salariale brute (démonstration)" value={fcfa(masse)} hint={`${AGENTS.length} agents`} />
        <Kpi label="Primes de garde du mois" value={fcfa(AGENTS.reduce((s, x) => s + x.gardes * 15000, 0))} hint="calculées depuis les plannings" />
        <Kpi label="Anomalies à corriger" value={anomalies.length - fixed.length} tone={anomalies.length - fixed.length ? "warn" : "ok"} />
        <Kpi label="Date de paiement" value="28/11/2026" />
      </div>
      <Panel title="Paie de novembre 2026">
        <div className="flex flex-wrap items-center gap-2">{STEPS.map((s, k) => <span key={s} className="flex items-center gap-2"><span className={cx("rounded-full px-3 py-1.5 text-sm font-semibold", k < step ? "bg-ok text-white" : k === step ? "bg-primary text-white" : "bg-bg text-muted")}>{k < step ? "✓ " : ""}{s}</span>{k < STEPS.length - 1 && <span className="text-muted">→</span>}</span>)}</div>
        <div className="mt-4">{step < STEPS.length ? <Btn disabled={step === 2 && fixed.length < anomalies.length} onClick={() => { setStep(step + 1); toast(step === 2 ? "Contrôles passés" : step === 3 ? "Paie validée par le directeur" : step === 4 ? "Fichier de virement envoyé à la banque, bulletins envoyés par SMS et e-mail" : "Étape terminée"); }}>{step === 2 ? "Valider les contrôles" : step === 3 ? "Valider la paie" : step === 4 ? "Générer les virements" : "Étape suivante"}</Btn> : <span className="font-semibold text-ok">✓ Paie de novembre terminée</span>}{step === 2 && fixed.length < anomalies.length && <span className="ml-3 text-sm text-warn">Corrigez les anomalies ci-dessous avant de continuer.</span>}</div>
      </Panel>
      <div className="mt-6 grid gap-6 xl:grid-cols-[1fr_420px]">
        <Panel title="Agents" pad={false}><Table rows={AGENTS} onRow={(x) => setSel(x.id)} pageSize={10} search={(x) => `${x.name} ${x.id}`} filters={[{ label: "Statut", options: ["Fonctionnaire", "Contractuel"], get: (x) => x.statut }]} cols={[{ key: "id", label: "Matricule", render: (x) => <span className="font-mono text-xs">{x.id}</span> }, { key: "name", label: "Nom", render: (x) => <b>{x.name}</b> }, { key: "fonction", label: "Fonction" }, { key: "statut", label: "Statut" }, { key: "brut", label: "Brut", render: (x) => fcfa(bulletin(x).brut), align: "right" }, { key: "net", label: "Net à payer", render: (x) => <b>{fcfa(bulletin(x).net)}</b>, align: "right" }]} /></Panel>
        <Panel title="Contrôles automatiques avant paiement"><ul className="flex flex-col gap-2 text-sm">{anomalies.map((x) => <li key={x.id} className={cx("rounded-xl border p-3", fixed.includes(x.id) ? "border-ok/30 bg-ok-soft" : "border-warn/40 bg-warn-soft")}><b>{x.ctrl}</b> — {x.agent.name}<br /><span className="text-muted">{x.detail}</span><div className="mt-2">{fixed.includes(x.id) ? <span className="font-semibold text-ok">✓ corrigé</span> : <Btn sm v="soft" onClick={() => { setFixed([...fixed, x.id]); toast("Anomalie corrigée et tracée"); }}>Corriger</Btn>}</div></li>)}</ul></Panel>
        <Panel title="Masse salariale mensuelle (M FCFA, hôpital)" className="xl:col-span-2"><Bars values={[398, 401, 400, 402, 405, 404, 406, 408, 409, 410, 411, 412]} labels={["Déc", "Jan", "Fév", "Mar", "Avr", "Mai", "Juin", "Juil", "Août", "Sep", "Oct", "Nov"]} highlightLast /></Panel>
      </div>
      <Modal open={!!a} onClose={() => setSel(null)} title={a ? `Bulletin de paie — ${a.name}` : ""} footer={<Btn onClick={printDoc}>🖨 Imprimer</Btn>}>
        {a && b && <div className="demo-doc rounded-xl border border-line bg-white p-5 text-sm">
          <div className="flex justify-between border-b-2 border-primary pb-3"><div><b className="text-primary">Centre hospitalier de démonstration</b><br /><span className="text-xs text-muted">Bulletin de paie — novembre 2026</span></div><div className="text-right text-xs">Matricule {a.id}<br />{a.grade}, échelon {a.echelon}<br />{a.statut}</div></div>
          <div className="my-3"><b>{a.name}</b> · {a.fonction} · {a.serviceName}</div>
          <table className="w-full"><tbody className="divide-y divide-line">{b.lines.map(([l, v]) => <tr key={l}><td className="py-1.5">{l}</td><td className="text-right tabular-nums">{fcfa(v)}</td></tr>)}<tr className="font-bold"><td className="py-1.5">Salaire brut</td><td className="text-right">{fcfa(b.brut)}</td></tr>{b.retenues.map(([l, v]) => <tr key={l} className="text-danger"><td className="py-1.5">{l}</td><td className="text-right tabular-nums">− {fcfa(v)}</td></tr>)}</tbody></table>
          <div className="mt-3 flex justify-between rounded-lg bg-primary-soft px-3 py-2 text-base"><b>Net à payer</b><b className="text-primary">{fcfa(b.net)}</b></div>
          <p className="mt-3 text-[10px] text-muted">Taux et barèmes illustratifs pour la démonstration ; ils sont paramétrables selon les textes en vigueur.</p>
        </div>}
      </Modal>
    </>
  );
}
export const _rh = [Progress];
