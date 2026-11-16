"use client";
import { useState } from "react";
import { MONTHS, REGIONS, SERIES } from "../data";
import { ModuleHead } from "../shell";
import { useDemo } from "../store";
import { Badge, Bars, Btn, HBars, KV, Kpi, Panel, Progress, Status, Table, Tabs, cx } from "../ui";
import { printDoc } from "./finance";

/* ================================================================ Déploiement national */
const WAVES = [
  { v: "Vague 1 — pilotes", period: "T1 2027 – T2 2027", hop: ["Hôpital pilote de Dakar (CHU)", "Hôpital régional de Thiès", "Hôpital de Pikine"], color: "#0b6b55" },
  { v: "Vague 2 — hôpitaux régionaux", period: "T3 2027 – T2 2028", hop: ["Saint-Louis", "Ziguinchor", "Kaolack", "Tambacounda", "Louga", "Diourbel", "Fatick", "Kolda", "Matam"], color: "#1d5fa8" },
  { v: "Vague 3 — généralisation", period: "T3 2028 – T4 2029", hop: ["Hôpitaux de district", "Centres de santé de référence", "Kédougou, Sédhiou, Kaffrine"], color: "#c9822b" },
];
const GANTT = [["Cadrage, conventions et hébergement souverain", 0, 3], ["Paramétrage national (nomenclatures, tarifs, référentiels)", 1, 4], ["Vague 1 — 3 hôpitaux pilotes", 3, 6], ["Évaluation des pilotes et ajustements", 8, 2], ["Vague 2 — 9 hôpitaux régionaux", 9, 12], ["Vague 3 — généralisation", 21, 15], ["Formation des utilisateurs (continue)", 3, 33], ["Interconnexion DPI national, DHIS2, CSU, IPM", 2, 10]] as const;
export function Deploiement() {
  const { toast } = useDemo();
  const [tab, setTab] = useState("feuille");
  const hop = REGIONS.map((r, i) => ({ id: r, r, vague: i < 2 ? 1 : i < 11 ? 2 : 3, statut: i < 1 ? "En production" : i < 2 ? "Formation" : i < 4 ? "Paramétrage" : "Planifié", adoption: i < 1 ? 92 : i < 2 ? 54 : i < 4 ? 12 : 0, users: [1146, 420, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0][i] }));
  const months = 36;
  return (
    <>
      <ModuleHead id="deploiement" />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-5">
        <Kpi label="Durée du déploiement national" value="3 ans" hint="2027 – 2029, en 3 vagues" />
        <Kpi label="Hôpitaux en production" value="1 / 41" hint="pilote en cours" />
        <Kpi label="Utilisateurs formés" value="1 566" />
        <Kpi label="Taux d'utilisation (pilote)" value="92 %" hint="des actes saisis dans le logiciel" tone="ok" />
        <Kpi label="Données hébergées" value="au Sénégal" hint="datacenter national" tone="ok" />
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "feuille", label: "Feuille de route" }, { id: "vagues", label: "Vagues de déploiement" }, { id: "hopitaux", label: "Suivi par région" }, { id: "formation", label: "Formation et accompagnement" }, { id: "gouvernance", label: "Gouvernance" }]} />
      <div className="mt-5">
        {tab === "feuille" && <Panel title="Calendrier sur 36 mois (2027 – 2029)" pad={false}><div className="overflow-x-auto p-5"><div className="min-w-[760px]">
          <div className="ml-[38%] grid grid-cols-3 text-xs font-bold text-muted">{["2027", "2028", "2029"].map((y) => <span key={y} className="border-l border-line pl-2">{y}</span>)}</div>
          {GANTT.map(([l, s, d], k) => <div key={l} className="mt-2 flex items-center"><span className="w-[38%] pr-3 text-sm">{l}</span><div className="relative h-7 flex-1 rounded bg-bg"><div className="absolute top-1 bottom-1 rounded text-[10px] font-semibold leading-5 text-white" style={{ left: `${(s / months) * 100}%`, width: `${(d / months) * 100}%`, background: k === 6 ? "#7a5bc4" : k === 7 ? "#5b6862" : s >= 21 ? "#c9822b" : s >= 9 ? "#1d5fa8" : "#0b6b55" }}><span className="px-2">{d} mois</span></div></div></div>)}
        </div></div></Panel>}
        {tab === "vagues" && <div className="grid gap-4 lg:grid-cols-3">{WAVES.map((w) => <Panel key={w.v} title={w.v} sub={w.period}><div className="mb-3 h-1.5 rounded-full" style={{ background: w.color }} /><ul className="flex flex-col gap-1.5 text-sm">{w.hop.map((h) => <li key={h}>• {h}</li>)}</ul></Panel>)}<Panel title="Pourquoi des vagues" className="lg:col-span-3"><p className="text-sm">On commence petit pour apprendre vite : les pilotes valident le paramétrage national, les formations et les interconnexions. Chaque vague suivante démarre plus vite, avec des formateurs issus des hôpitaux précédents.</p></Panel></div>}
        {tab === "hopitaux" && <Panel pad={false}><Table rows={hop} pageSize={14} cols={[{ key: "r", label: "Région", render: (x) => <b>{x.r}</b> }, { key: "vague", label: "Vague", render: (x) => <Badge tone={x.vague === 1 ? "primary" : x.vague === 2 ? "info" : "warn"}>Vague {x.vague}</Badge> }, { key: "statut", label: "Étape", render: (x) => <Status s={x.statut === "En production" ? "Terminé" : x.statut === "Formation" ? "En cours" : x.statut === "Paramétrage" ? "Planifiée" : "En attente"} /> }, { key: "adoption", label: "Utilisation du logiciel", render: (x) => <div className="w-36"><div className="text-xs">{x.adoption} %</div><Progress value={x.adoption} tone={x.adoption >= 80 ? "ok" : x.adoption ? "warn" : "primary"} /></div> }, { key: "users", label: "Utilisateurs", align: "right" }]} /></Panel>}
        {tab === "formation" && <div className="grid gap-6 xl:grid-cols-2"><Panel title="Dispositif de formation"><ul className="flex flex-col gap-2 text-sm">{["Formateurs référents formés dans chaque hôpital (1 pour 30 utilisateurs)", "Formation par métier : 2 h pour l'accueil, 4 h pour les soignants, 1 jour pour les référents", "Modules en ligne en français et en wolof, sur téléphone", "Assistance sur place les 4 premières semaines, puis téléphonique", "Environnement d'entraînement identique à la production"].map((x) => <li key={x} className="rounded-xl bg-bg px-3 py-2">✓ {x}</li>)}</ul></Panel><Panel title="Utilisateurs formés (pilote, cumul)"><Bars values={[0, 40, 180, 420, 690, 880, 1010, 1100, 1146, 1240, 1400, 1566]} labels={MONTHS} highlightLast /></Panel></div>}
        {tab === "gouvernance" && <div className="grid gap-6 xl:grid-cols-2"><Panel title="Instances"><KV items={[["Comité de pilotage", "Ministère de la Santé (présidence), CSU, DHIS2, directeurs d'hôpitaux — trimestriel"], ["Comité technique", "Cellule informatique du Ministère, éditeur, référents des hôpitaux — mensuel"], ["Comité des utilisateurs", "Médecins, infirmiers, gestionnaires — évolutions demandées par le terrain"], ["Propriété des données", "État du Sénégal ; hébergement souverain"], ["Réversibilité", "Export complet des données dans des formats ouverts à tout moment"]]} /></Panel><Panel title="Indicateurs de réussite suivis"><ul className="flex flex-col gap-3">{[["Hôpitaux en production", 2], ["Actes saisis dans le logiciel (pilote)", 92], ["Rapports DHIS2 automatiques", 100], ["Satisfaction des utilisateurs", 76]].map(([l, v]) => <li key={l as string}><div className="flex justify-between text-sm"><b>{l}</b><span>{v} %</span></div><Progress value={v as number} tone={(v as number) >= 80 ? "ok" : "warn"} /></li>)}</ul><Btn className="mt-4" v="secondary" onClick={() => toast("Rapport d'avancement du déploiement généré pour le comité de pilotage")}>Rapport pour le comité de pilotage</Btn></Panel></div>}
      </div>
    </>
  );
}

/* ================================================================ Tableau de bord : rapport mensuel imprimable */
export function DbRapport() {
  const rec = SERIES.recettes;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex justify-end"><Btn onClick={printDoc}>🖨 Imprimer le rapport</Btn></div>
      <div className="demo-doc mx-auto w-full max-w-4xl rounded-xl border border-line bg-white p-8 text-sm">
        <div className="flex justify-between border-b-2 border-primary pb-3"><div><b className="text-lg text-primary">Rapport mensuel de la direction</b><br /><span className="text-xs text-muted">Centre hospitalier de démonstration · Dakar</span></div><div className="text-right text-xs">Novembre 2026<br />Généré automatiquement le 16/11/2026</div></div>
        <h4 className="mt-5 font-bold">1. Faits marquants</h4>
        <ul className="ml-5 mt-1 list-disc"><li>Activité stable : 4 812 consultations, 1 286 admissions.</li><li>Recettes du mois : {rec[11]} M FCFA, en hausse de 3 % sur un an.</li><li>Délai de remboursement par les organismes ramené à 38 jours (−51 jours).</li><li>Alerte : rougeole à Kolda, 14 cas ; riposte déclenchée.</li></ul>
        <h4 className="mt-4 font-bold">2. Indicateurs clés</h4>
        <table className="mt-1 w-full"><tbody className="divide-y divide-line">{[["Taux d'occupation des lits", "88 %", "85 %"], ["Durée moyenne de séjour", "4,9 jours", "5,5 jours"], ["Attente moyenne aux urgences", "22 min", "30 min"], ["Taux d'encaissement", "87 %", "80 %"], ["Infections associées aux soins", "3,1 %", "< 5 %"], ["Satisfaction des patients", "78 %", "75 %"]].map(([l, v, c]) => <tr key={l}><td className="py-1.5">{l}</td><td className="text-right font-semibold">{v}</td><td className="text-right text-muted">objectif {c}</td></tr>)}</tbody></table>
        <h4 className="mt-4 font-bold">3. Recettes sur 12 mois (M FCFA)</h4>
        <div className="mt-2"><Bars values={rec} labels={MONTHS} highlightLast height={140} /></div>
        <h4 className="mt-4 font-bold">4. Points d&apos;attention et décisions proposées</h4>
        <ul className="ml-5 mt-1 list-disc"><li>Médecine saturée : renforcer les sorties anticipées et la contre-référence.</li><li>Arriérés de l&apos;État (42 M FCFA) : présenter l&apos;état certifié au Ministère des Finances.</li><li>Titre 2 (médicaments) engagé à 85 % : virement de crédits avant le 15 décembre.</li></ul>
        <div className="mt-6 border-t border-line pt-2 text-[10px] text-muted">Toutes les données proviennent du système d&apos;information ; aucune ressaisie. Démonstration — données fictives.</div>
      </div>
    </div>
  );
}

/* ================================================================ Hospitalisation : application mobile des soignants */
export function AppSoignant() {
  const { toast } = useDemo();
  const [s, setS] = useState("liste");
  const [v, setV] = useState({ ta: "", t: "", spo2: "" });
  return (
    <div className="grid items-start gap-8 lg:grid-cols-[360px_1fr]">
      <div className="mx-auto w-[340px] rounded-[42px] border-[10px] border-[#17201c] bg-[#17201c] shadow-2xl"><div className="overflow-hidden rounded-[32px] bg-bg">
        <div className="bg-[#0a3f33] px-5 pb-4 pt-7 text-white"><div className="text-xs opacity-80">Khady Diouf · infirmière</div><div className="text-lg font-bold">Médecine interne · 12 patients</div></div>
        <div className="min-h-[440px] p-3">
          {s === "liste" && <ul className="flex flex-col gap-2">{[["Lit 3", "Fatou SARR", "08:00 Ceftriaxone", true], ["Lit 4", "Aminata DIOP", "Constantes à prendre", true], ["Lit 5", "Modou GUEYE", "Insuline 07:30 ✓", false], ["Lit 7", "Awa NIANG", "NEWS 5 : réévaluer", true]].map(([l, n, t, todo]) => <li key={l as string}><button onClick={() => setS("patient")} className="flex w-full items-center justify-between rounded-2xl bg-surface p-3 text-left shadow-sm"><span><b>{l} · {n}</b><br /><span className={cx("text-xs", (t as string).includes("NEWS") ? "text-danger" : "text-muted")}>{t}</span></span>{todo && <span className="h-2.5 w-2.5 rounded-full bg-warn" />}</button></li>)}</ul>}
          {s === "patient" && <div><button onClick={() => setS("liste")} className="mb-2 text-sm font-semibold text-primary">← Patients</button><div className="rounded-2xl bg-surface p-3 shadow-sm"><b>Lit 4 · Aminata DIOP</b><div className="text-xs text-danger">⚠ Allergie : pénicilline</div></div><div className="mt-3 grid grid-cols-2 gap-2"><button onClick={() => setS("constantes")} className="rounded-2xl bg-surface p-4 text-sm font-semibold shadow-sm">🌡 Constantes</button><button onClick={() => { toast("Bracelet scanné : bonne patiente. Médicament scanné : bonne dose, bonne heure."); }} className="rounded-2xl bg-surface p-4 text-sm font-semibold shadow-sm">▦ Scanner</button><button onClick={() => toast("Transmission dictée et enregistrée")} className="rounded-2xl bg-surface p-4 text-sm font-semibold shadow-sm">🎙 Transmission</button><button onClick={() => toast("Photo de la plaie ajoutée au dossier")} className="rounded-2xl bg-surface p-4 text-sm font-semibold shadow-sm">📷 Photo de plaie</button></div></div>}
          {s === "constantes" && <div><button onClick={() => setS("patient")} className="mb-2 text-sm font-semibold text-primary">← Aminata DIOP</button><div className="flex flex-col gap-2">{([["ta", "Tension (ex. 120/80)"], ["t", "Température °C"], ["spo2", "SpO2 %"]] as const).map(([k, l]) => <input key={k} value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} placeholder={l} className="rounded-xl border border-line bg-surface px-3 py-3 text-sm" />)}<button onClick={() => { toast(Number(v.t.replace(",", ".")) >= 38.5 ? "Constantes enregistrées — fièvre : le médecin est prévenu" : "Constantes enregistrées"); setS("liste"); setV({ ta: "", t: "", spo2: "" }); }} className="mt-1 rounded-xl bg-primary py-3 font-semibold text-white">Enregistrer</button></div></div>}
        </div></div></div>
      <Panel title="L'application mobile des soignants"><ul className="grid gap-3 text-sm sm:grid-cols-2">{["Liste des patients et tâches du service, au lit du malade", "Saisie des constantes en quelques secondes, alerte automatique", "Scan du bracelet et du médicament avant chaque administration", "Transmissions dictées à la voix", "Photo de plaie versée au dossier", "Fonctionne sans réseau, synchronisation au retour du Wi-Fi"].map((x) => <li key={x} className="rounded-xl bg-bg p-3">✓ {x}</li>)}</ul></Panel>
    </div>
  );
}
export const _d10 = [HBars];
