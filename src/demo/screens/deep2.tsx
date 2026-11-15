"use client";
import { useEffect, useMemo, useState } from "react";
import { MONTHS, REGIONS, SERIES, SERVICES, fullName } from "../data";
import { payerGroup } from "../finance-data";
import { ModuleHead } from "../shell";
import { fcfa, useDemo } from "../store";
import { Badge, Bars, Btn, Donut, Drawer, Field, HBars, Input, KV, Kpi, Lines, Modal, Panel, Progress, Select, Status, Table, Tabs, Textarea, cx } from "../ui";
import { PatientBanner, PatientPicker } from "./common";
import { printDoc } from "./finance";

const Steps = ({ items, at }: { items: string[]; at: number }) => <div className="flex flex-wrap items-center gap-1 text-xs">{items.map((s, i) => <span key={s} className="flex items-center gap-1"><span className={cx("rounded-full px-2.5 py-1 font-semibold", at >= i ? "bg-primary text-white" : "bg-bg text-muted")}>{s}</span>{i < items.length - 1 && <span className="text-muted">→</span>}</span>)}</div>;

/* ================================================================ Aide à la décision */
type Reco = { level: "danger" | "warn" | "info"; title: string; why: string; actions: string[]; source: string };
export function AideDecision() {
  const { toast } = useDemo();
  const [tab, setTab] = useState("simulateur");
  const [c, setC] = useState({ age: 34, t: 39.2, fc: 112, fr: 24, tas: 98, tad: 60, conscience: false, grossesse: 0, prot: 0, tdr: "Positif", drepano: true, toux: false, poids: 58, crea: 9 });
  const n = (k: keyof typeof c) => (e: React.ChangeEvent<HTMLInputElement>) => setC({ ...c, [k]: Number(e.target.value) });
  const qsofa = Number(c.fr >= 22) + Number(c.tas <= 100) + Number(c.conscience);
  const recos = useMemo(() => {
    const r: Reco[] = [];
    if (c.age >= 15 && qsofa >= 2) r.push({ level: "danger", title: `Suspicion de sepsis (qSOFA ${qsofa}/3)`, why: "Fréquence respiratoire ≥ 22, TA systolique ≤ 100 ou trouble de conscience.", actions: ["Hémocultures puis antibiothérapie dans l'heure", "Lactates, NFS, créatinine", "Remplissage 30 ml/kg si hypotension", "Avis réanimation"], source: "Protocole sepsis de l'adulte" });
    if (c.t >= 38 && c.tdr === "Positif") { const grave = c.conscience || c.tas < 80 || c.fr >= 30; r.push({ level: grave ? "danger" : "warn", title: grave ? "Paludisme grave" : "Paludisme simple confirmé", why: `Fièvre ${String(c.t).replace(".", ",")} °C et TDR positif${grave ? " avec signe de gravité" : ""}.`, actions: grave ? ["Artésunate injectable", "Hospitalisation", "Glycémie, hémoglobine", "Surveillance de la conscience"] : ["Combinaison à base d'artémisinine (ACT) 3 jours", "Paracétamol", "Revoir si pas d'amélioration à 48 h"], source: "PNLP Sénégal" }); }
    if (c.t >= 38 && c.tdr === "Négatif") r.push({ level: "info", title: "Fièvre avec TDR négatif", why: "Le paludisme est peu probable.", actions: ["Rechercher un foyer infectieux (urinaire, pulmonaire, ORL)", "NFS, CRP"], source: "PCIME / médecine" });
    if (c.drepano && (c.t >= 38 || c.fr >= 24)) r.push({ level: "warn", title: "Drépanocytose : risque de syndrome thoracique aigu", why: "Patient drépanocytaire fébrile ou polypnéique.", actions: ["Radiographie thoracique", "Hydratation, antalgiques adaptés", "Pas d'AINS en cas d'atteinte rénale", "Oxygène si SpO2 < 95 %"], source: "Centre national de la drépanocytose" });
    if (c.grossesse >= 20 && (c.tas >= 140 || c.tad >= 90)) { const sev = c.tas >= 160 || c.tad >= 110 || c.prot >= 2; r.push({ level: sev ? "danger" : "warn", title: sev ? "Pré-éclampsie sévère" : "Hypertension de la grossesse", why: `TA ${c.tas}/${c.tad} à ${c.grossesse} SA${c.prot ? `, protéinurie ${"+".repeat(c.prot)}` : ""}.`, actions: sev ? ["Sulfate de magnésium (protocole)", "Antihypertenseur", "Avis gynécologue en urgence", "Discuter l'extraction fœtale"] : ["Bilan : protéinurie, créatinine, plaquettes", "Surveillance rapprochée"], source: "SMNI — santé de la mère" }); }
    if (c.age < 5 && (c.fr >= 50 || c.conscience)) r.push({ level: "danger", title: "Enfant de moins de 5 ans : signe de danger", why: "Respiration rapide ou léthargie.", actions: ["Classer selon la PCIME", "Traitement pré-transfert", "Hospitaliser ou référer"], source: "PCIME (OMS)" });
    if (c.toux) r.push({ level: "info", title: "Toux de plus de 2 semaines : dépistage de la tuberculose", why: "Critère de cas présumé.", actions: ["Test GeneXpert sur crachat", "Radiographie thoracique", "Proposer le dépistage du VIH"], source: "PNT" });
    const cl = Math.round(((140 - c.age) * c.poids) / (7.2 * c.crea));
    if (c.age >= 15 && cl < 60) r.push({ level: "warn", title: `Fonction rénale diminuée (clairance ≈ ${cl} ml/min)`, why: "Calcul de Cockcroft-Gault.", actions: ["Adapter les doses des médicaments éliminés par le rein", "Éviter les AINS et les produits néphrotoxiques"], source: "Pharmacie" });
    return r;
  }, [c, qsofa]);
  const LIB = [["Prise en charge du paludisme simple et grave", "PNLP Sénégal", "Fièvre + TDR positif, ou signes de gravité", "2025"], ["Prise en charge intégrée des maladies de l'enfant (PCIME)", "MSAS / OMS", "Enfant de moins de 5 ans", "2024"], ["Pré-éclampsie et éclampsie", "SMNI", "TA ≥ 140/90 après 20 SA", "2024"], ["Sepsis de l'adulte", "Société de réanimation", "qSOFA ≥ 2", "2025"], ["Crise drépanocytaire", "Centre national de la drépanocytose", "Drépanocytaire + douleur ou fièvre", "2023"], ["Dépistage de la tuberculose", "PNT", "Toux > 2 semaines", "2024"], ["Ajustement des doses (insuffisance rénale)", "Pharmacie", "Clairance < 60 ml/min", "2025"]].map((r, i) => ({ id: String(i), proto: r[0], source: r[1], decl: r[2], v: r[3] }));
  return (
    <>
      <ModuleHead id="aide-decision" />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi label="Protocoles nationaux intégrés" value="46" />
        <Kpi label="Alertes affichées ce mois" value="1 932" />
        <Kpi label="Alertes suivies d'effet" value="71 %" tone="ok" />
        <Kpi label="Recommandations en cours" value={recos.length} hint="pour le cas ci-dessous" />
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "simulateur", label: "Simulateur clinique" }, { id: "calculateurs", label: "Calculateurs" }, { id: "protocoles", label: "Bibliothèque de protocoles", count: LIB.length }]} />
      <div className="mt-5">
        {tab === "simulateur" && <div className="grid gap-6 xl:grid-cols-[420px_1fr]">
          <Panel title="Données du patient" sub="Changez les valeurs : les recommandations se mettent à jour">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Âge (ans)"><Input type="number" value={c.age} onChange={n("age")} /></Field><Field label="Température °C"><Input type="number" step="0.1" value={c.t} onChange={n("t")} /></Field>
              <Field label="Fréquence cardiaque"><Input type="number" value={c.fc} onChange={n("fc")} /></Field><Field label="Fréquence respiratoire"><Input type="number" value={c.fr} onChange={n("fr")} /></Field>
              <Field label="TA systolique"><Input type="number" value={c.tas} onChange={n("tas")} /></Field><Field label="TA diastolique"><Input type="number" value={c.tad} onChange={n("tad")} /></Field>
              <Field label="Grossesse (SA, 0 si non)"><Input type="number" value={c.grossesse} onChange={n("grossesse")} /></Field><Field label="Protéinurie (croix)"><Input type="number" min={0} max={4} value={c.prot} onChange={n("prot")} /></Field>
              <Field label="TDR paludisme"><Select value={c.tdr} onChange={(e) => setC({ ...c, tdr: e.target.value })}><option>Positif</option><option>Négatif</option><option>Non fait</option></Select></Field><Field label="Poids (kg)"><Input type="number" value={c.poids} onChange={n("poids")} /></Field>
              <Field label="Créatinine (mg/l)"><Input type="number" value={c.crea} onChange={n("crea")} /></Field>
            </div>
            <div className="mt-3 flex flex-col gap-2 text-sm">{([["conscience", "Trouble de la conscience"], ["drepano", "Drépanocytose connue"], ["toux", "Toux depuis plus de 2 semaines"]] as const).map(([k, l]) => <label key={k} className="flex items-center gap-2"><input type="checkbox" checked={c[k] as boolean} onChange={(e) => setC({ ...c, [k]: e.target.checked })} />{l}</label>)}</div>
            <div className="mt-4 flex flex-wrap gap-2 text-xs"><span className="text-muted">Cas types :</span><button className="rounded-full border border-line px-2 py-0.5" onClick={() => setC({ ...c, age: 26, t: 37.2, fc: 96, fr: 20, tas: 168, tad: 112, conscience: false, grossesse: 34, prot: 3, tdr: "Non fait", drepano: false, toux: false })}>Femme enceinte</button><button className="rounded-full border border-line px-2 py-0.5" onClick={() => setC({ ...c, age: 3, t: 39.6, fc: 150, fr: 56, tas: 90, tad: 55, conscience: true, grossesse: 0, prot: 0, tdr: "Positif", drepano: false, toux: false, poids: 13 })}>Enfant de 3 ans</button><button className="rounded-full border border-line px-2 py-0.5" onClick={() => setC({ ...c, age: 67, t: 38.6, fc: 118, fr: 26, tas: 88, tad: 50, conscience: true, grossesse: 0, prot: 0, tdr: "Négatif", drepano: false, toux: false, poids: 70, crea: 21 })}>Sepsis</button></div>
          </Panel>
          <div className="flex flex-col gap-3">
            {recos.length === 0 && <Panel title="Aucune alerte"><p className="text-sm text-muted">Les données saisies ne déclenchent aucun protocole.</p></Panel>}
            {recos.map((r) => <div key={r.title} className={cx("rounded-2xl border p-5", r.level === "danger" ? "border-danger/40 bg-danger-soft" : r.level === "warn" ? "border-warn/40 bg-warn-soft" : "border-info/30 bg-info-soft")}>
              <div className="flex items-start justify-between gap-3"><b className={cx("text-base", r.level === "danger" ? "text-danger" : r.level === "warn" ? "text-warn" : "text-info")}>{r.level === "danger" ? "⚠ " : ""}{r.title}</b><Badge>{r.source}</Badge></div>
              <p className="mt-1 text-sm text-muted">{r.why}</p>
              <ul className="mt-2 grid gap-1 text-sm sm:grid-cols-2">{r.actions.map((a) => <li key={a}>✓ {a}</li>)}</ul>
              <div className="mt-3 flex gap-2"><Btn sm onClick={() => toast("Conduite à tenir ajoutée à la prescription, à valider par le médecin")}>Appliquer</Btn><Btn sm v="ghost" onClick={() => toast("Alerte ignorée : motif demandé et tracé", "warn")}>Ignorer</Btn></div>
            </div>)}
            <p className="text-xs text-muted">Le système propose ; le médecin décide. Chaque suggestion acceptée ou ignorée est tracée.</p>
          </div>
        </div>}
        {tab === "calculateurs" && <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
          <Panel title="qSOFA"><p className="text-sm">FR ≥ 22 : {c.fr >= 22 ? "oui" : "non"} · TAS ≤ 100 : {c.tas <= 100 ? "oui" : "non"} · conscience : {c.conscience ? "altérée" : "normale"}</p><div className={cx("mt-3 rounded-xl p-3 text-center text-2xl font-black", qsofa >= 2 ? "bg-danger-soft text-danger" : "bg-ok-soft text-ok")}>{qsofa} / 3</div></Panel>
          <Panel title="Clairance de la créatinine (Cockcroft-Gault)"><KV items={[["Âge", `${c.age} ans`], ["Poids", `${c.poids} kg`], ["Créatinine", `${c.crea} mg/l`]]} /><div className="mt-3 rounded-xl bg-primary-soft p-3 text-center text-2xl font-black text-primary">{Math.round(((140 - c.age) * c.poids) / (7.2 * c.crea))} ml/min</div></Panel>
          <Panel title="Indice de masse corporelle"><KV items={[["Poids", `${c.poids} kg`], ["Taille", "1,65 m"]]} /><div className="mt-3 rounded-xl bg-primary-soft p-3 text-center text-2xl font-black text-primary">{(c.poids / 1.65 ** 2).toFixed(1).replace(".", ",")}</div></Panel>
        </div>}
        {tab === "protocoles" && <Panel pad={false}><Table rows={LIB} cols={[{ key: "proto", label: "Protocole", render: (x) => <b>{x.proto}</b> }, { key: "source", label: "Source" }, { key: "decl", label: "Se déclenche quand…" }, { key: "v", label: "Version" }]} /></Panel>}
      </div>
    </>
  );
}

/* ================================================================ Programmes prioritaires */
export function Programmes() {
  const { toast } = useDemo();
  const [tab, setTab] = useState("vih");
  const [relances, setRelances] = useState([["Patient VIH n° 0412", "CNLS — VIH", "12 jours", "En retard"], ["Patient TB n° 0088", "PNT — Tuberculose", "5 jours", "En retard"], ["Enfant n° 2231", "PEV — Penta 3", "21 jours", "En retard"], ["Patient VIH n° 0517", "CNLS — VIH", "34 jours", "En retard"], ["Patiente n° 1190", "SMNI — CPN4", "9 jours", "En retard"]].map((r, i) => ({ id: String(i), patient: r[0], prog: r[1], retard: r[2], statut: r[3] })));
  const VACC = [["BCG", "Naissance", 98], ["Polio 0", "Naissance", 95], ["Penta 1", "6 semaines", 97], ["Penta 2", "10 semaines", 95], ["Penta 3", "14 semaines", 94], ["Pneumocoque 3", "14 semaines", 92], ["Rotavirus 2", "10 semaines", 90], ["Rougeole-Rubéole 1", "9 mois", 89], ["Fièvre jaune", "9 mois", 88], ["Rougeole-Rubéole 2", "15 mois", 76]] as const;
  return (
    <>
      <ModuleHead id="programmes" />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-5">
        <Kpi label="File active VIH" value="1 208" hint="patients sous traitement" />
        <Kpi label="Charge virale indétectable" value="86 %" hint="objectif 95 %" tone="warn" />
        <Kpi label="Succès thérapeutique TB" value="89 %" hint="objectif 90 %" tone="warn" />
        <Kpi label="Couverture Penta 3" value="94 %" tone="ok" />
        <Kpi label="Patients à relancer" value={relances.filter((x) => x.statut === "En retard").length} tone="danger" />
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "vih", label: "VIH (CNLS)" }, { id: "tb", label: "Tuberculose (PNT)" }, { id: "palu", label: "Paludisme (PNLP)" }, { id: "pev", label: "Vaccination (PEV)" }, { id: "smni", label: "Santé de la mère (SMNI)" }, { id: "relances", label: "Relances", count: relances.filter((x) => x.statut === "En retard").length }]} />
      <div className="mt-5">
        {tab === "vih" && <div className="grid gap-6 xl:grid-cols-2"><Panel title="Cascade de soins VIH (objectifs 95-95-95)"><ul className="flex flex-col gap-4">{[["Personnes connaissant leur statut", 91], ["Sous traitement antirétroviral", 93], ["Charge virale indétectable", 86]].map(([l, v]) => <li key={l as string}><div className="flex justify-between text-sm"><b>{l}</b><span>{v} % · objectif 95 %</span></div><Progress value={v as number} tone={(v as number) >= 95 ? "ok" : "warn"} /></li>)}</ul></Panel><Panel title="Nouveaux patients mis sous traitement"><Bars values={[18, 21, 16, 24, 22, 19, 25, 27, 23, 26, 22, 24]} labels={MONTHS} highlightLast /><p className="mt-2 text-xs text-muted">Les noms ne sont jamais affichés dans les listes : identifiant codé seulement.</p></Panel></div>}
        {tab === "tb" && <div className="grid gap-6 xl:grid-cols-2"><Panel title="Résultats de la cohorte T2 2026 (143 patients)"><HBars items={[{ label: "Guéris", value: 98 }, { label: "Traitement terminé", value: 29 }, { label: "Perdus de vue", value: 7, tone: "warn" }, { label: "Décédés", value: 6, tone: "danger" }, { label: "Échecs", value: 3, tone: "danger" }]} /></Panel><Panel title="Dépistage"><KV items={[["Cas présumés testés (GeneXpert)", "412"], ["Cas confirmés", "61"], ["Résistance à la rifampicine", "2"], ["Patients TB testés pour le VIH", "98 %"]]} /></Panel></div>}
        {tab === "palu" && <div className="grid gap-6 xl:grid-cols-2"><Panel title="Cas confirmés par mois"><Lines labels={MONTHS} series={[{ name: "Cas confirmés", values: SERIES.paludisme }]} refLine={{ value: 700, label: "seuil épidémique" }} /></Panel><Panel title="Qualité de la prise en charge"><KV items={[["Cas suspects testés (TDR ou goutte épaisse)", "98 %"], ["Cas confirmés traités par ACT", "97 %"], ["Paludisme grave traité par artésunate", "100 %"], ["Décès hospitaliers liés au paludisme", "4 ce trimestre"]]} /></Panel></div>}
        {tab === "pev" && <div className="grid gap-6 xl:grid-cols-[1fr_380px]"><Panel title="Couverture vaccinale des enfants suivis (%)"><ul className="flex flex-col gap-3">{VACC.map(([v, a, p]) => <li key={v}><div className="flex justify-between text-sm"><span><b>{v}</b> <span className="text-xs text-muted">({a})</span></span><span>{p} %</span></div><Progress value={p} tone={p >= 90 ? "ok" : "warn"} /></li>)}</ul></Panel><Panel title="Taux d'abandon"><KV items={[["Penta 1 → Penta 3", "3,1 %"], ["RR1 → RR2", "14,6 %"]]} /><p className="mt-3 text-sm text-warn">Le RR2 est la dose la plus oubliée : relance SMS automatique 1 semaine avant les 15 mois.</p></Panel></div>}
        {tab === "smni" && <div className="grid gap-6 xl:grid-cols-2"><Panel title="Suivi des consultations prénatales (%)"><HBars items={[{ label: "CPN 1", value: 96 }, { label: "CPN 2", value: 88 }, { label: "CPN 3", value: 79 }, { label: "CPN 4 et plus", value: 71 }]} unit=" %" max={100} /></Panel><Panel title="Indicateurs de la naissance"><KV items={[["Accouchements assistés", "100 %"], ["Taux de césarienne", "19 %"], ["Nouveau-nés avec allaitement dans l'heure", "84 %"], ["Consultation postnatale à J7", "62 %"]]} /></Panel></div>}
        {tab === "relances" && <Panel pad={false} title="Patients en retard de rendez-vous ou de traitement"><Table rows={relances} cols={[{ key: "patient", label: "Patient (identifiant codé)", render: (x) => <b>{x.patient}</b> }, { key: "prog", label: "Programme" }, { key: "retard", label: "Retard" }, { key: "statut", label: "Statut", render: (x) => <Status s={x.statut} /> }, { key: "a", label: "", render: (x) => x.statut === "En retard" ? <span className="flex gap-1"><Btn sm v="soft" onClick={() => { setRelances(relances.map((y) => (y.id === x.id ? { ...y, statut: "Relancé" } : y))); toast("SMS de rappel envoyé (message neutre, sans mention de la maladie)"); }}>SMS</Btn><Btn sm v="ghost" onClick={() => { setRelances(relances.map((y) => (y.id === x.id ? { ...y, statut: "Relancé" } : y))); toast("Visite à domicile confiée à l'agent communautaire"); }}>Agent communautaire</Btn></span> : null }]} /></Panel>}
      </div>
    </>
  );
}

/* ================================================================ Entrepôt de données */
const AGE = (a: number) => (a < 5 ? "0-4 ans" : a < 15 ? "5-14 ans" : a < 25 ? "15-24 ans" : a < 45 ? "25-44 ans" : a < 60 ? "45-59 ans" : "60 ans et plus");
export function Entrepot() {
  const { invoices, visits, labs, patients, patient, toast } = useDemo();
  const [ind, setInd] = useState("factures");
  const [dim, setDim] = useState("service");
  const [per, setPer] = useState(90);
  const [saved, setSaved] = useState([["Durée moyenne de séjour par service", "Direction", "Mensuelle", "01/11"], ["Réadmissions à 30 jours", "Qualité", "Mensuelle", "01/11"], ["Consommation d'antibiotiques par service", "Pharmacie", "Mensuelle", "01/11"], ["Recettes par payeur", "Finances", "Hebdomadaire", "11/11"]].map((r, i) => ({ id: String(i), n: r[0], a: r[1], f: r[2], d: r[3] })));
  const IND: Record<string, string> = { factures: "Nombre de factures", montant: "Montant facturé (FCFA)", passages: "Passages (consultations et hospitalisations)", examens: "Examens de laboratoire", patients: "Patients enregistrés" };
  const DIM: Record<string, string> = { service: "Service", payeur: "Payeur", sexe: "Sexe", age: "Tranche d'âge", region: "Région" };
  const data = useMemo(() => {
    const m = new Map<string, number>();
    const addv = (k: string, v: number) => m.set(k, (m.get(k) ?? 0) + v);
    const pDim = (pid: string, svc?: string) => { const p = patient(pid); if (dim === "service") return SERVICES.find((s) => s.id === svc)?.name ?? "Non précisé"; if (!p) return "?"; return dim === "payeur" ? payerGroup(p.payer) : dim === "sexe" ? (p.sex === "F" ? "Femmes" : "Hommes") : dim === "age" ? AGE(p.age) : p.region; };
    const lim = per * 1440;
    if (ind === "factures" || ind === "montant") invoices.filter((i) => i.ago <= lim && i.status !== "Annulée").forEach((i) => addv(pDim(i.patientId, i.service), ind === "montant" ? i.total : 1));
    if (ind === "passages") visits.filter((v) => v.ago <= lim).forEach((v) => addv(pDim(v.patientId, v.service), 1));
    if (ind === "examens") labs.forEach((l) => addv(dim === "service" ? "Laboratoire central" : pDim(l.patientId), l.tests.length));
    if (ind === "patients") patients.forEach((p) => addv(dim === "service" ? "Tous services" : pDim(p.id), 1));
    return Array.from(m.entries()).map(([label, value]) => ({ id: label, label, value })).sort((a, b) => b.value - a.value);
  }, [ind, dim, per, invoices, visits, labs, patients, patient]);
  const total = data.reduce((a, x) => a + x.value, 0);
  return (
    <>
      <ModuleHead id="entrepot" />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi label="Historique disponible" value="6 ans" />
        <Kpi label="Rapports enregistrés" value={saved.length + 138} />
        <Kpi label="Mise à jour" value="chaque nuit à 2 h" />
        <Kpi label="Données des patients" value="pseudonymisées" tone="ok" hint="pour les usages statistiques" />
      </div>
      <Panel title="Explorer les données, sans programmer" sub="Choisissez un indicateur et un axe d'analyse : le résultat est calculé sur les données réelles de la démonstration">
        <div className="grid gap-3 md:grid-cols-4">
          <Field label="Indicateur"><Select value={ind} onChange={(e) => setInd(e.target.value)}>{Object.entries(IND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
          <Field label="Analysé par"><Select value={dim} onChange={(e) => setDim(e.target.value)}>{Object.entries(DIM).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
          <Field label="Période"><Select value={per} onChange={(e) => setPer(Number(e.target.value))}><option value={30}>30 derniers jours</option><option value={90}>90 derniers jours</option><option value={3650}>Tout l&apos;historique</option></Select></Field>
          <div className="flex items-end gap-2"><Btn onClick={() => { setSaved([{ id: String(Date.now()), n: `${IND[ind]} par ${DIM[dim].toLowerCase()}`, a: "Direction", f: "Mensuelle", d: "15/11" }, ...saved]); toast("Rapport enregistré : il sera recalculé et envoyé chaque mois"); }}>Enregistrer</Btn><Btn v="secondary" onClick={() => toast("Export Excel généré")}>Exporter</Btn></div>
        </div>
        <div className="mt-6 grid gap-6 xl:grid-cols-[1fr_380px]">
          <div><div className="mb-2 text-sm"><b>{IND[ind]}</b> par {DIM[dim].toLowerCase()} — total <b>{ind === "montant" ? fcfa(total) : total.toLocaleString("fr-FR")}</b></div><HBars items={data.slice(0, 12).map((x) => ({ label: x.label, value: ind === "montant" ? Math.round(x.value / 1000) : x.value }))} unit={ind === "montant" ? " k" : ""} /></div>
          <div>{data.length > 1 && data.length <= 8 && <Donut parts={data.map((x) => ({ label: x.label, value: x.value }))} center={`${data.length}`} sub="catégories" />}<table className="mt-3 w-full text-sm"><tbody className="divide-y divide-line">{data.slice(0, 10).map((x) => <tr key={x.id}><td className="py-1.5">{x.label}</td><td className="text-right tabular-nums">{ind === "montant" ? fcfa(x.value) : x.value}</td><td className="w-14 text-right text-muted">{Math.round((x.value / Math.max(1, total)) * 100)} %</td></tr>)}</tbody></table></div>
        </div>
      </Panel>
      <Panel title="Rapports enregistrés" className="mt-6" pad={false}><Table rows={saved} cols={[{ key: "n", label: "Rapport", render: (x) => <b>{x.n}</b> }, { key: "a", label: "Auteur" }, { key: "f", label: "Fréquence" }, { key: "d", label: "Dernière exécution" }]} /></Panel>
    </>
  );
}

/* ================================================================ Ambulances */
type Veh = { id: string; type: string; status: string; crew: string; pos: string; fuel: number; km: number; mission?: string; eta?: number };
export function Ambulances() {
  const { toast } = useDemo();
  const [veh, setVeh] = useState<Veh[]>([
    { id: "AMB-01", type: "Ambulance de réanimation", status: "En mission", crew: "Ababacar Seck, IDE Diallo", pos: "Route de Rufisque, Thiaroye", fuel: 62, km: 148_200, mission: "Transfert — pré-éclampsie (PS Yeumbeul)", eta: 14 },
    { id: "AMB-02", type: "Ambulance de transport", status: "En mission", crew: "Modou Cissé", pos: "Avenue Cheikh Anta Diop", fuel: 41, km: 201_540, mission: "Transfert vers dialyse (Le Dantec)", eta: 9 },
    { id: "AMB-03", type: "Ambulance de transport", status: "Disponible", crew: "Alioune Mbengue", pos: "Base — hôpital", fuel: 88, km: 96_300 },
    { id: "AMB-04", type: "Ambulance de réanimation", status: "Disponible", crew: "Pape Ndiaye, IDE Sarr", pos: "Base — hôpital", fuel: 93, km: 74_120 },
    { id: "AMB-05", type: "Ambulance de transport", status: "Indisponible", crew: "—", pos: "Garage (vidange, freins)", fuel: 20, km: 233_900 },
    { id: "AMB-06", type: "Véhicule de liaison", status: "Disponible", crew: "Lamine Faye", pos: "Base — hôpital", fuel: 70, km: 58_700 },
  ]);
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ type: "Transfert inter-hôpitaux", from: "", to: "Hôpital de Fann", veh: "AMB-04", prio: "Urgente" });
  useEffect(() => { const k = setInterval(() => setVeh((vs) => vs.map((v) => (v.eta && v.eta > 0 ? { ...v, eta: v.eta - 1 } : v))), 3000); return () => clearInterval(k); }, []);
  const [log] = useState([["15/11", "AMB-01", "Plein de carburant", "62 l", "48 600 FCFA"], ["14/11", "AMB-05", "Vidange et freins", "—", "185 000 FCFA"], ["13/11", "AMB-02", "Plein de carburant", "55 l", "43 100 FCFA"], ["10/11", "AMB-03", "Contrôle de l'oxygène embarqué", "—", "—"]].map((r, i) => ({ id: String(i), d: r[0], v: r[1], o: r[2], q: r[3], c: r[4] })));
  return (
    <>
      <ModuleHead id="ambulances" actions={<Btn onClick={() => setOpen(true)}>+ Nouvelle mission</Btn>} />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi label="Véhicules disponibles" value={`${veh.filter((v) => v.status === "Disponible").length} / ${veh.length}`} tone="ok" />
        <Kpi label="Missions en cours" value={veh.filter((v) => v.status === "En mission").length} />
        <Kpi label="Délai moyen de départ" value="7 min" tone="ok" />
        <Kpi label="Liaison SAMU national" value="1515" hint="appels transférés automatiquement" />
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {veh.map((v) => <div key={v.id} className={cx("rounded-2xl border bg-surface p-4 shadow-sm", v.status === "En mission" ? "border-primary" : v.status === "Indisponible" ? "border-danger/40" : "border-line")}>
          <div className="flex items-start justify-between"><div><b className="text-lg">{v.id}</b><div className="text-xs text-muted">{v.type}</div></div><Status s={v.status === "En mission" ? "En cours" : v.status === "Indisponible" ? "Bloqué" : "Disponible"} /></div>
          <div className="mt-3 text-sm"><div>👤 {v.crew}</div><div>📍 {v.pos}</div>{v.mission && <div className="mt-2 rounded-lg bg-primary-soft px-3 py-2"><b>{v.mission}</b><br /><span className="text-xs">{v.eta ? `Arrivée estimée dans ${v.eta} min` : "Arrivé à destination"}</span></div>}</div>
          <div className="mt-3"><div className="flex justify-between text-xs text-muted"><span>Carburant</span><span>{v.fuel} % · {v.km.toLocaleString("fr-FR")} km</span></div><Progress value={v.fuel} tone={v.fuel < 25 ? "danger" : "ok"} /></div>
          {v.status === "En mission" && <Btn sm v="secondary" className="mt-3" onClick={() => { setVeh(veh.map((y) => (y.id === v.id ? { ...y, status: "Disponible", mission: undefined, eta: undefined, pos: "Base — hôpital" } : y))); toast(`${v.id} : mission terminée, kilométrage enregistré`); }}>Terminer la mission</Btn>}
        </div>)}
      </div>
      <Panel title="Carnet de bord (carburant et entretien)" className="mt-6" pad={false}><Table rows={log} cols={[{ key: "d", label: "Date" }, { key: "v", label: "Véhicule", render: (x) => <b>{x.v}</b> }, { key: "o", label: "Opération" }, { key: "q", label: "Quantité" }, { key: "c", label: "Coût", align: "right" }]} /></Panel>
      <Modal open={open} onClose={() => setOpen(false)} title="Nouvelle mission" footer={<Btn disabled={!f.from} onClick={() => { setVeh(veh.map((v) => (v.id === f.veh ? { ...v, status: "En mission", mission: `${f.type} — ${f.from} → ${f.to}`, eta: 18, pos: "En route" } : v))); setOpen(false); toast(`${f.veh} engagé : équipe prévenue par SMS, service d'accueil informé`); }}>Engager le véhicule</Btn>}>
        <div className="grid gap-3"><Field label="Type de mission"><Select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}><option>Transfert inter-hôpitaux</option><option>Prise en charge à domicile</option><option>Retour à domicile</option></Select></Field><div className="grid grid-cols-2 gap-3"><Field label="Départ"><Input value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} placeholder="Ex. : CS de Pikine" /></Field><Field label="Destination"><Input value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} /></Field></div><div className="grid grid-cols-2 gap-3"><Field label="Véhicule"><Select value={f.veh} onChange={(e) => setF({ ...f, veh: e.target.value })}>{veh.filter((v) => v.status === "Disponible").map((v) => <option key={v.id}>{v.id}</option>)}</Select></Field><Field label="Priorité"><Select value={f.prio} onChange={(e) => setF({ ...f, prio: e.target.value })}><option>Vitale</option><option>Urgente</option><option>Programmée</option></Select></Field></div></div>
      </Modal>
    </>
  );
}

/* ================================================================ Codage */
const CODES_SUG: Record<string, [string, string, number][]> = {
  "S-26-8812": [["1F40", "Paludisme à P. falciparum", 96], ["3A51", "Drépanocytose avec crise", 81], ["3A9Z", "Anémie", 64]],
  "S-26-8813": [["BD10", "Insuffisance cardiaque congestive", 91], ["BA00", "Hypertension artérielle essentielle", 88], ["5A11", "Diabète de type 2", 72]],
  "S-26-8814": [["CA40", "Pneumopathie", 88], ["5B71", "Malnutrition", 57]],
  "S-26-8816": [["DB10", "Appendicite aiguë", 94]],
};
export function Codage() {
  const { toast } = useDemo();
  const [sejours, setSejours] = useState([["S-26-8812", "Médecine interne", "Aminata DIOP", "5 j", "Fièvre, douleurs osseuses, TDR positif, Hb 8,4 g/dl", "À coder"], ["S-26-8813", "Cardiologie", "Homme, 71 ans", "8 j", "Dyspnée, œdèmes, TA 172/95, glycémie 2,1 g/l", "À coder"], ["S-26-8814", "Pédiatrie", "Enfant, 2 ans", "6 j", "Toux, fièvre, foyer radiologique, PB 121 mm", "À coder"], ["S-26-8816", "Chirurgie", "Femme, 24 ans", "3 j", "Douleur fosse iliaque droite, appendicectomie", "À coder"], ["S-26-8815", "Maternité", "Femme, 29 ans", "2 j", "Accouchement par voie basse", "Validé"]].map((r) => ({ id: r[0], service: r[1], patient: r[2], duree: r[3], resume: r[4], statut: r[5] })));
  const [sel, setSel] = useState<string | null>(null);
  const [dp, setDp] = useState("");
  const [das, setDas] = useState<string[]>([]);
  const s = sejours.find((x) => x.id === sel);
  const sug = sel ? CODES_SUG[sel] ?? [] : [];
  return (
    <>
      <ModuleHead id="codage" />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi label="Séjours codés sous 15 jours" value="94 %" tone="ok" />
        <Kpi label="Séjours à coder" value={sejours.filter((x) => x.statut === "À coder").length} tone="warn" />
        <Kpi label="Suggestions acceptées" value="78 %" />
        <Kpi label="Classification" value="CIM-11" hint="OMS, version française" />
      </div>
      <Panel pad={false} title="Séjours terminés" sub="Le système lit le dossier et propose des codes"><Table rows={sejours} onRow={(x) => { setSel(x.id); setDp(CODES_SUG[x.id]?.[0]?.[0] ?? ""); setDas([]); }} cols={[{ key: "id", label: "Séjour", render: (x) => <span className="font-mono text-xs">{x.id}</span> }, { key: "service", label: "Service" }, { key: "patient", label: "Patient", render: (x) => <b>{x.patient}</b> }, { key: "duree", label: "Durée" }, { key: "resume", label: "Éléments du dossier" }, { key: "statut", label: "Statut", render: (x) => <Status s={x.statut} /> }]} /></Panel>
      <Drawer wide open={!!s} onClose={() => setSel(null)} title={s ? `Codage du séjour ${s.id}` : ""} footer={s && s.statut !== "Validé" && <Btn disabled={!dp} onClick={() => { setSejours(sejours.map((x) => (x.id === s.id ? { ...x, statut: "Validé" } : x))); toast(`Séjour codé : diagnostic principal ${dp}${das.length ? ` + ${das.length} associé(s)` : ""}, transmis aux statistiques nationales`); setSel(null); }}>Valider le codage</Btn>}>
        {s && <>
          <KV items={[["Service", s.service], ["Patient", s.patient], ["Durée", s.duree], ["Éléments repérés dans le dossier", s.resume]]} />
          <h4 className="mb-2 mt-5 font-bold">Codes proposés</h4>
          <ul className="flex flex-col gap-2">{sug.map(([code, lib, conf]) => <li key={code} className="flex items-center justify-between gap-3 rounded-xl border border-line px-3 py-2 text-sm"><span><b className="font-mono">{code}</b> {lib}<div className="mt-1 w-40"><Progress value={conf} tone={conf >= 80 ? "ok" : "warn"} /></div><span className="text-xs text-muted">confiance {conf} %</span></span><span className="flex gap-1"><Btn sm v={dp === code ? "primary" : "secondary"} onClick={() => { setDp(code); setDas(das.filter((x) => x !== code)); }}>Principal</Btn><Btn sm v={das.includes(code) ? "primary" : "secondary"} disabled={dp === code} onClick={() => setDas(das.includes(code) ? das.filter((x) => x !== code) : [...das, code])}>Associé</Btn></span></li>)}{sug.length === 0 && <li className="text-sm text-muted">Séjour déjà codé.</li>}</ul>
          {dp && <div className="mt-4 rounded-xl bg-primary-soft p-4 text-sm"><b>Résultat :</b> diagnostic principal <b className="font-mono">{dp}</b>{das.length > 0 && <> · associés <b className="font-mono">{das.join(", ")}</b></>}<br /><span className="text-muted">Niveau de sévérité {das.length >= 2 ? "3" : das.length === 1 ? "2" : "1"} — utilisé pour les statistiques et le financement à l&apos;activité.</span></div>}
        </>}
      </Drawer>
    </>
  );
}

/* ================================================================ Décès : certificat électronique */
const CAUSES: [string, string][] = [["choc septique", "1G41"], ["pneumopathie", "CA40"], ["paludisme grave", "1F45"], ["hémorragie du post-partum", "JA43"], ["infarctus du myocarde", "BA41"], ["accident vasculaire cérébral", "8B20"], ["insuffisance rénale", "GB61"], ["diabète", "5A11"], ["hypertension artérielle", "BA00"], ["traumatisme crânien", "NA07"], ["tuberculose", "1B10"], ["VIH", "1C62"]];
const codeOf = (t: string) => CAUSES.find(([l]) => t.toLowerCase().includes(l))?.[1];
export function Deces() {
  const { patient, toast } = useDemo();
  const [tab, setTab] = useState("registre");
  const [reg, setReg] = useState([["DC-0413", "Homme, 58 ans", "Réanimation", "1G41 Sepsis", "15/11", "Constaté"], ["DC-0412", "Homme, 71 ans", "Médecine", "BA41 Infarctus du myocarde", "14/11", "Déclaré à l'état civil"], ["DC-0411", "Femme, 29 ans", "Maternité", "JA43 Hémorragie du post-partum", "13/11", "Corps remis"], ["DC-0410", "Garçon, 2 ans", "Pédiatrie", "1F45 Paludisme grave", "12/11", "Corps remis"]].map((r) => ({ id: r[0], defunt: r[1], service: r[2], cause: r[3], date: r[4], statut: r[5] })));
  const [step, setStep] = useState(0);
  const [pid, setPid] = useState<string | null>(null);
  const [c, setC] = useState({ a: "Choc septique", b: "Pneumopathie", c: "", d: "", ii: "Diabète", heure: "15/11/2026 06:10", femme: "Non" });
  const p = pid ? patient(pid) : undefined;
  const STEPS = ["Défunt", "Causes du décès", "Vérification", "Certificat signé"];
  const initial = codeOf(c.c || c.b || c.a);
  return (
    <>
      <ModuleHead id="deces" />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi label="Décès ce mois" value={reg.length + 34} />
        <Kpi label="Certificats électroniques" value="100 %" tone="ok" />
        <Kpi label="Cause initiale codée (CIM-11)" value="97 %" tone="ok" />
        <Kpi label="Délai de déclaration à l'état civil" value="< 24 h" tone="ok" />
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "registre", label: "Registre", count: reg.length }, { id: "certificat", label: "Nouveau certificat" }, { id: "morgue", label: "Morgue" }, { id: "revues", label: "Revues de mortalité" }]} />
      <div className="mt-5">
        {tab === "registre" && <Panel pad={false}><Table rows={reg} cols={[{ key: "id", label: "N°", render: (x) => <b>{x.id}</b> }, { key: "defunt", label: "Défunt" }, { key: "service", label: "Service" }, { key: "cause", label: "Cause initiale (CIM-11)" }, { key: "date", label: "Date" }, { key: "statut", label: "Statut", render: (x) => <Status s={x.statut} /> }, { key: "a", label: "", render: (x) => x.statut === "Constaté" ? <Btn sm v="soft" onClick={() => { setReg(reg.map((y) => (y.id === x.id ? { ...y, statut: "Déclaré à l'état civil" } : y))); toast("Déclaration transmise à l'état civil et au système national (DHIS2)"); }}>Déclarer</Btn> : null }]} /></Panel>}
        {tab === "certificat" && <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
          <Panel title="Certificat de décès électronique (modèle OMS)"><Steps items={STEPS} at={step} /><div className="mt-5">
            {step === 0 && <>{p ? <PatientBanner p={p} compact link={false} /> : <PatientPicker onPick={(x) => setPid(x.id)} />}<div className="mt-3 grid grid-cols-2 gap-3"><Field label="Date et heure du décès"><Input value={c.heure} onChange={(e) => setC({ ...c, heure: e.target.value })} /></Field><Field label="Femme enceinte ou accouchée depuis moins de 42 jours"><Select value={c.femme} onChange={(e) => setC({ ...c, femme: e.target.value })}><option>Non</option><option>Oui</option></Select></Field></div><Btn className="mt-4" disabled={!p} onClick={() => setStep(1)}>Suivant</Btn></>}
            {step === 1 && <><p className="mb-3 text-sm text-muted">Partie I : enchaînement des causes, de la cause directe (a) à la cause initiale (la dernière renseignée).</p>{([["a", "a) Cause directe du décès"], ["b", "b) due à"], ["c", "c) due à"], ["ii", "Partie II : autres états ayant contribué"]] as const).map(([k, l]) => <div key={k} className="mb-3 grid grid-cols-[1fr_90px] items-end gap-2"><Field label={l}><Input value={c[k]} onChange={(e) => setC({ ...c, [k]: e.target.value })} /></Field><span className="pb-2 font-mono text-sm">{codeOf(c[k]) ?? "—"}</span></div>)}<div className="flex gap-2"><Btn v="secondary" onClick={() => setStep(0)}>Retour</Btn><Btn disabled={!c.a} onClick={() => setStep(2)}>Suivant</Btn></div></>}
            {step === 2 && <><ul className="flex flex-col gap-2 text-sm">{[["Enchaînement logique des causes", true], [`Cause initiale codée : ${initial ?? "à préciser"}`, !!initial], ["Décès maternel à déclarer en revue (SDMR)", c.femme === "Oui"], ["Médecin certificateur identifié : Dr Cheikh Fall", true]].map(([l, ok]) => <li key={l as string} className={cx("rounded-lg px-3 py-2", ok ? "bg-ok-soft text-ok" : "bg-bg")}>{ok ? "✓" : "○"} {l}</li>)}</ul><div className="mt-4 flex gap-2"><Btn v="secondary" onClick={() => setStep(1)}>Retour</Btn><Btn onClick={() => { setStep(3); setReg([{ id: `DC-04${14 + reg.length}`, defunt: p ? `${p.sex === "F" ? "Femme" : "Homme"}, ${p.age} ans` : "", service: "Médecine", cause: `${initial ?? ""} ${c.c || c.b || c.a}`, date: "15/11", statut: "Constaté" }, ...reg]); toast("Certificat signé électroniquement"); }}>Signer le certificat</Btn></div></>}
            {step === 3 && p && <><div className="demo-doc rounded-xl border border-line bg-white p-5 text-sm"><div className="border-b-2 border-primary pb-2 font-black text-primary">CERTIFICAT DE DÉCÈS — Centre hospitalier de démonstration</div><div className="mt-3"><b>{fullName(p)}</b> · {p.age} ans · NIN {p.nin ?? "—"}<br />Décédé(e) le {c.heure}</div><div className="mt-3"><b>Partie I</b><br />a) {c.a} ({codeOf(c.a) ?? "—"})<br />b) {c.b || "—"} ({codeOf(c.b) ?? "—"})<br />{c.c && <>c) {c.c} ({codeOf(c.c) ?? "—"})<br /></>}<b>Partie II</b> : {c.ii || "—"}</div><div className="mt-3">Cause initiale retenue : <b>{initial}</b></div><div className="mt-4 text-xs text-muted">Signé électroniquement par Dr Cheikh Fall · volet médical confidentiel</div></div><div className="mt-4 flex gap-2"><Btn onClick={printDoc}>🖨 Imprimer</Btn><Btn v="secondary" onClick={() => { toast("Volet administratif transmis à l'état civil ; famille informée des démarches"); }}>Transmettre à l&apos;état civil</Btn><Btn v="ghost" onClick={() => { setStep(0); setPid(null); }}>Nouveau</Btn></div></>}
          </div></Panel>
          <Panel title="Pourquoi c'est important"><ul className="flex flex-col gap-2 text-sm"><li className="rounded-xl bg-bg px-3 py-2">Des causes de décès fiables pour toute la politique de santé</li><li className="rounded-xl bg-bg px-3 py-2">Codage CIM-11 automatique de la cause initiale</li><li className="rounded-xl bg-bg px-3 py-2">Décès maternels et néonatals signalés pour revue</li><li className="rounded-xl bg-bg px-3 py-2">Déclaration à l&apos;état civil sans déplacement de la famille</li></ul></Panel>
        </div>}
        {tab === "morgue" && <Panel pad={false}><Table rows={[["Case 1", "DC-0413", "15/11 06:40", "Oui", "Occupé"], ["Case 2", "DC-0412", "14/11 22:10", "Oui", "Occupé"], ["Case 3", "—", "—", "—", "Libre"], ["Case 4", "DC-0408", "13/11 11:00", "Oui", "Occupé"], ["Case 5", "—", "—", "—", "Libre"]].map((r) => ({ id: r[0], c: r[0], d: r[1], e: r[2], f: r[3], s: r[4] }))} cols={[{ key: "c", label: "Case", render: (x) => <b>{x.c}</b> }, { key: "d", label: "Défunt" }, { key: "e", label: "Entrée" }, { key: "f", label: "Famille prévenue" }, { key: "s", label: "Statut", render: (x) => <Status s={x.s} /> }]} /></Panel>}
        {tab === "revues" && <Panel pad={false}><Table rows={[["12/11", "DC-0411", "Décès maternel (SDMR)", "Retard de transfusion : procédure de la banque de sang revue"], ["05/11", "DC-0398", "Décès néonatal", "Réanimation néonatale conforme"], ["28/10", "DC-0381", "Revue de morbi-mortalité chirurgicale", "Aucun écart"]].map((r, i) => ({ id: String(i), d: r[0], c: r[1], t: r[2], k: r[3] }))} cols={[{ key: "d", label: "Date" }, { key: "c", label: "Cas", render: (x) => <b>{x.c}</b> }, { key: "t", label: "Type de revue" }, { key: "k", label: "Conclusion" }]} /></Panel>}
      </div>
    </>
  );
}

/* ================================================================ Nutrition */
export function Nutrition() {
  const { toast } = useDemo();
  const [tab, setTab] = useState("evaluation");
  const [e, setE] = useState({ mois: 18, pb: 112, poids: 7.6, oedemes: false, appetit: true });
  const [suivi, setSuivi] = useState([["Mamadou SY, 2 ans", "Pédiatrie", "PB 108 mm", "Malnutrition aiguë sévère", "F-75 puis F-100", "En cours"], ["Ndèye FAYE, 18 mois", "Pédiatrie", "PB 121 mm", "Malnutrition modérée", "Aliment thérapeutique prêt à l'emploi", "En cours"], ["Alioune DIOP, 65 ans", "Médecine", "IMC 16,8", "Dénutrition", "Compléments oraux", "En cours"], ["Aïssatou BA, 3 ans", "Pédiatrie", "PB 128 mm", "Guérie", "Sortie du programme", "Terminé"]].map((r, i) => ({ id: String(i), patient: r[0], service: r[1], mesure: r[2], etat: r[3], prise: r[4], statut: r[5] })));
  const cls = e.oedemes || e.pb < 115 ? "Malnutrition aiguë sévère" : e.pb < 125 ? "Malnutrition aiguë modérée" : "Normal";
  const compl = cls.includes("sévère") && (!e.appetit || e.oedemes);
  const ages = ["Naissance", "6 mois", "12 mois", "18 mois", "24 mois"];
  const med = [3.3, 7.9, 9.6, 10.9, 12.2], m2 = [2.5, 6.4, 7.7, 8.8, 9.7], m3 = [2.1, 5.7, 6.9, 7.8, 8.6];
  const child = [3.0, 6.8, 7.4, e.poids, e.poids + 0.2];
  return (
    <>
      <ModuleHead id="nutrition" />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi label="Repas servis aujourd'hui" value="1 386" />
        <Kpi label="Enfants en malnutrition suivis" value="137" />
        <Kpi label="Taux de guérison (MAS)" value="84 %" hint="norme : plus de 75 %" tone="ok" />
        <Kpi label="Dépistage à l'admission" value="92 %" tone="ok" />
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "evaluation", label: "Évaluation d'un enfant" }, { id: "suivi", label: "Suivi nutritionnel", count: suivi.length }, { id: "regimes", label: "Régimes prescrits" }]} />
      <div className="mt-5">
        {tab === "evaluation" && <div className="grid gap-6 xl:grid-cols-[400px_1fr]">
          <Panel title="Mesures (enfant de 6 à 59 mois)">
            <div className="grid grid-cols-2 gap-3"><Field label="Âge (mois)"><Input type="number" value={e.mois} onChange={(x) => setE({ ...e, mois: Number(x.target.value) })} /></Field><Field label="Poids (kg)"><Input type="number" step="0.1" value={e.poids} onChange={(x) => setE({ ...e, poids: Number(x.target.value) })} /></Field><Field label="Périmètre brachial (mm)"><Input type="number" value={e.pb} onChange={(x) => setE({ ...e, pb: Number(x.target.value) })} /></Field></div>
            <div className="mt-3 flex flex-col gap-2 text-sm"><label className="flex items-center gap-2"><input type="checkbox" checked={e.oedemes} onChange={(x) => setE({ ...e, oedemes: x.target.checked })} />Œdèmes bilatéraux</label><label className="flex items-center gap-2"><input type="checkbox" checked={e.appetit} onChange={(x) => setE({ ...e, appetit: x.target.checked })} />Test de l&apos;appétit réussi</label></div>
            <div className={cx("mt-4 rounded-xl border p-4 text-sm", cls.includes("sévère") ? "border-danger/40 bg-danger-soft" : cls.includes("modérée") ? "border-warn/40 bg-warn-soft" : "border-ok/30 bg-ok-soft")}><b className={cls.includes("sévère") ? "text-danger" : cls.includes("modérée") ? "text-warn" : "text-ok"}>{cls}</b><p className="mt-1 text-muted">{cls.includes("sévère") ? (compl ? "Avec complications : hospitalisation, lait thérapeutique F-75 puis F-100." : "Sans complication : prise en charge ambulatoire avec aliment thérapeutique prêt à l'emploi.") : cls.includes("modérée") ? "Supplémentation nutritionnelle et suivi tous les 15 jours." : "Conseils nutritionnels, prochain contrôle à la consultation."}</p><p className="mt-1 text-xs text-muted">Seuils OMS : PB inférieur à 115 mm = sévère ; de 115 à 124 mm = modérée.</p></div>
            {cls !== "Normal" && <Btn className="mt-3" onClick={() => { setSuivi([{ id: String(Date.now()), patient: `Enfant, ${e.mois} mois`, service: "Pédiatrie", mesure: `PB ${e.pb} mm`, etat: cls, prise: compl ? "F-75 puis F-100" : "Aliment thérapeutique prêt à l'emploi", statut: "En cours" }, ...suivi]); toast("Enfant inscrit au programme de nutrition, rendez-vous de suivi créé"); }}>Inscrire au programme</Btn>}
          </Panel>
          <Panel title="Courbe poids pour l'âge (repères OMS approximatifs)"><Lines labels={ages} series={[{ name: "Médiane", values: med, color: "#16a34a" }, { name: "−2 écarts-types", values: m2, color: "#d97706", dashed: true }, { name: "−3 écarts-types", values: m3, color: "#dc2626", dashed: true }, { name: "Enfant (dernière valeur projetée)", values: child, color: "#1d4ed8" }]} /><p className="mt-2 text-xs text-muted">La courbe de l&apos;enfant (bleu) passe sous le seuil de −2 écarts-types après 6 mois : alerte automatique au pédiatre.</p></Panel>
        </div>}
        {tab === "suivi" && <Panel pad={false}><Table rows={suivi} cols={[{ key: "patient", label: "Patient", render: (x) => <b>{x.patient}</b> }, { key: "service", label: "Service" }, { key: "mesure", label: "Mesure" }, { key: "etat", label: "État" }, { key: "prise", label: "Prise en charge" }, { key: "statut", label: "Statut", render: (x) => <Status s={x.statut} /> }]} /></Panel>}
        {tab === "regimes" && <Panel title="Régimes prescrits aujourd'hui (patients)"><HBars items={[{ label: "Normal", value: 1172 }, { label: "Diabétique", value: 86 }, { label: "Sans sel", value: 64 }, { label: "Mixé / semi-liquide", value: 31 }, { label: "Hyperprotéiné", value: 21 }, { label: "Pauvre en potassium (rénal)", value: 12 }]} /><p className="mt-3 text-xs text-muted">Le régime prescrit dans le dossier part directement à la cuisine.</p></Panel>}
      </div>
    </>
  );
}
export const _d2 = [Textarea, REGIONS, Donut];
