"use client";
import { ApiCatalogue, IdsrHebdo, Terminologies } from "./deep8";
import { Capacites, Continuite, DroitsPatients, Epidemies, RupturesNat, Sessions } from "./deep7";
import Link from "next/link";
import { useState } from "react";
import { DRUGS, MONTHS, REGIONS, SERIES, fullName } from "../data";
import { ModuleHead } from "../shell";
import { ROLES, ago, fcfa, useDemo } from "../store";
import { Badge, Bars, Btn, Field, HBars, Input, Kpi, Lines, Panel, Progress, Select, Status, Table, Tabs, Textarea, cx } from "../ui";
import { PatientBanner, PatientPicker } from "./common";

/* ================================================================ Vue nationale */
const REG = REGIONS.map((r, i) => ({ id: r, region: r, hopitaux: [9, 4, 3, 2, 3, 2, 2, 3, 2, 3, 1, 2, 2, 3][i], equipes: [9, 4, 2, 2, 3, 1, 2, 3, 1, 2, 1, 1, 1, 2][i], occupation: [91, 78, 74, 66, 81, 63, 70, 77, 59, 72, 55, 68, 61, 75][i], palu: [4, 9, 12, 14, 22, 26, 8, 6, 18, 41, 63, 52, 47, 33][i], ruptures: [1, 2, 3, 2, 4, 5, 2, 1, 4, 6, 7, 5, 4, 3][i], deces: [1.9, 2.4, 2.6, 2.2, 3.1, 3.4, 2.7, 2.3, 3.6, 3.9, 4.4, 4.1, 3.8, 3.2][i] }));
// grille simplifiée de la carte du Sénégal (col, ligne)
const POS: Record<string, [number, number]> = { "Saint-Louis": [2, 0], Louga: [1, 1], Matam: [4, 1], Dakar: [0, 2], Thiès: [1, 2], Diourbel: [2, 2], Fatick: [1, 3], Kaolack: [2, 3], Kaffrine: [3, 3], Tambacounda: [4, 3], Ziguinchor: [1, 4], Sédhiou: [2, 4], Kolda: [3, 4], Kédougou: [5, 4] };
function VueNationaleMain() {
  const [ind, setInd] = useState<"palu" | "occupation" | "ruptures" | "deces">("palu");
  const labels = { palu: "Cas de paludisme / 1000 hab.", occupation: "Occupation des lits (%)", ruptures: "Ruptures de médicaments", deces: "Mortalité hospitalière (%)" };
  const max = Math.max(...REG.map((r) => r[ind]));
  const shade = (v: number) => `color-mix(in srgb, ${ind === "occupation" ? "#1d5fa8" : "#c0392b"} ${Math.round(15 + (v / max) * 75)}%, white)`;
  return (
    <>
      
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-5">
        <Kpi label="Hôpitaux connectés" value={`${REG.reduce((a, r) => a + r.equipes, 0)} / ${REG.reduce((a, r) => a + r.hopitaux, 0)}`} hint="déploiement en cours" />
        <Kpi label="Patients avec dossier national" value="3,8 M" delta="+210 000 ce mois" tone="ok" />
        <Kpi label="Lits disponibles maintenant" value="1 284" hint="toutes régions" />
        <Kpi label="Alertes épidémiques" value="2" tone="danger" hint="rougeole Kolda, paludisme Kédougou" />
        <Kpi label="Rapports DHIS2 à temps" value="94 %" tone="ok" />
      </div>
      <div className="grid gap-6 xl:grid-cols-[1fr_420px]">
        <Panel title="Carte des 14 régions" actions={<Select value={ind} onChange={(e) => setInd(e.target.value as typeof ind)} className="w-auto">{Object.entries(labels).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>}>
          <div className="grid grid-cols-6 gap-2">
            {Array.from({ length: 5 }).flatMap((_, row) => Array.from({ length: 6 }, (_, col) => { const r = REG.find((x) => POS[x.region][0] === col && POS[x.region][1] === row); return r ? <div key={`${row}-${col}`} className="rounded-xl p-3 text-center shadow-sm" style={{ background: shade(r[ind]) }}><div className="text-xs font-semibold">{r.region}</div><div className="text-xl font-black">{String(r[ind]).replace(".", ",")}</div></div> : <div key={`${row}-${col}`} />; }))}
          </div>
          <p className="mt-3 text-xs text-muted">{labels[ind]} — données agrégées et anonymisées remontées automatiquement par chaque hôpital.</p>
        </Panel>
        <Panel title="Alertes nationales">
          <ul className="flex flex-col gap-3 text-sm">
            <li className="rounded-xl border border-danger/30 bg-danger-soft p-3"><b className="text-danger">Rougeole — district de Kolda</b><br />14 cas en 7 jours (seuil épidémique : 5). Équipe de riposte informée.</li>
            <li className="rounded-xl border border-danger/30 bg-danger-soft p-3"><b className="text-danger">Paludisme — Kédougou</b><br />+38 % par rapport à la même semaine l&apos;an dernier.</li>
            <li className="rounded-xl border border-warn/40 bg-warn-soft p-3"><b className="text-warn">Ruptures d&apos;ACT</b><br />7 structures sous le seuil. Réapprovisionnement SEN-PNA déclenché.</li>
            <li className="rounded-xl border border-info/30 bg-info-soft p-3"><b className="text-info">Saturation des urgences — Dakar</b><br />3 hôpitaux à plus de 95 %. Délestage proposé vers Pikine et Rufisque.</li>
          </ul>
        </Panel>
        <Panel title="Comparaison des régions" pad={false} className="xl:col-span-2">
          <Table rows={REG} pageSize={14} cols={[{ key: "region", label: "Région", render: (r) => <b>{r.region}</b> }, { key: "eq", label: "Hôpitaux équipés", render: (r) => <div className="w-36"><div className="text-xs">{r.equipes} / {r.hopitaux}</div><Progress value={(r.equipes / r.hopitaux) * 100} /></div>, value: (r) => r.equipes / r.hopitaux }, { key: "occupation", label: "Occupation", render: (r) => `${r.occupation} %`, align: "right" }, { key: "palu", label: "Paludisme /1000", align: "right" }, { key: "ruptures", label: "Ruptures", align: "right", render: (r) => <span className={cx(r.ruptures >= 5 && "font-bold text-danger")}>{r.ruptures}</span>, value: (r) => r.ruptures }, { key: "deces", label: "Mortalité hosp.", render: (r) => `${String(r.deces).replace(".", ",")} %`, align: "right", value: (r) => r.deces }]} />
        </Panel>
      </div>
    </>
  );
}

/* ================================================================ Rapports nationaux (DHIS2) */
function RapportsNationauxMain() {
  const { dhis2Send, messages, online } = useDemo();
  const reps = [
    { id: "r1", name: "Rapport mensuel d'activités (RMA) — novembre", ds: "SNIS-RMA", due: "05/12/2026", status: "Prêt", completeness: 100 },
    { id: "r2", name: "Surveillance hebdomadaire des maladies à déclaration obligatoire — S46", ds: "IDSR", due: "17/11/2026", status: "Prêt", completeness: 100 },
    { id: "r3", name: "Santé de la mère et du nouveau-né — novembre", ds: "SMNI", due: "05/12/2026", status: "En cours", completeness: 82 },
    { id: "r4", name: "Programme national de lutte contre le paludisme", ds: "PNLP", due: "05/12/2026", status: "En cours", completeness: 76 },
    { id: "r5", name: "Tuberculose et VIH — trimestre 4", ds: "PNT / CNLS", due: "10/01/2027", status: "En cours", completeness: 41 },
    { id: "r6", name: "Rapport d'activités — octobre", ds: "SNIS-RMA", due: "05/11/2026", status: "Envoyé", completeness: 100 },
  ];
  const [sent, setSent] = useState<string[]>([]);
  const ind = [["Consultations curatives", 4812], ["Cas de paludisme confirmés (TDR/GE)", 612], ["Accouchements assistés", 312], ["Décès maternels", 1], ["Enfants vaccinés (Penta 3)", 428], ["Cas suspects de rougeole", 3]] as const;
  return (
    <>
      
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi label="Rapports produits automatiquement" value="100 %" hint="aucune ressaisie" tone="ok" />
        <Kpi label="Promptitude" value="96 %" delta="+31 points" tone="ok" />
        <Kpi label="Complétude" value="98 %" tone="ok" />
        <Kpi label="Temps gagné par mois" value="≈ 60 h" hint="pour le service statistiques" />
      </div>
      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <Panel title="Rapports à transmettre au Ministère" pad={false}>
          <Table rows={reps} cols={[{ key: "name", label: "Rapport", render: (r) => <span><b>{r.name}</b><br /><span className="text-xs text-muted">ensemble de données {r.ds}</span></span> }, { key: "due", label: "Échéance" }, { key: "c", label: "Complétude", render: (r) => <div className="w-28"><div className="text-xs">{r.completeness} %</div><Progress value={r.completeness} tone={r.completeness === 100 ? "ok" : "warn"} /></div> }, { key: "status", label: "Statut", render: (r) => <Status s={sent.includes(r.id) ? (online ? "Envoyé" : "En attente") : r.status} /> }, { key: "a", label: "", render: (r) => r.status === "Prêt" && !sent.includes(r.id) ? <Btn sm onClick={() => { dhis2Send(); setSent([...sent, r.id]); }}>Envoyer à DHIS2</Btn> : null }]} />
        </Panel>
        <Panel title="Aperçu du RMA — novembre">
          <ul className="divide-y divide-line text-sm">{ind.map(([k, v]) => <li key={k} className="flex justify-between py-2"><span>{k}</span><b className="tabular-nums">{v.toLocaleString("fr-FR")}</b></li>)}</ul>
          <p className="mt-3 text-xs text-muted">Chaque chiffre est calculé à partir des dossiers. Cliquez sur un indicateur pour voir les patients concernés (accès réservé).</p>
        </Panel>
        <Panel title="Derniers échanges avec DHIS2" className="xl:col-span-2" pad={false}>
          <ul className="divide-y divide-line">{messages.filter((m) => m.system === "DHIS2").slice(0, 6).map((m) => <li key={m.id} className="flex items-center gap-3 px-5 py-2.5 text-sm"><span className="w-28 text-xs text-muted">{ago(m.ago)}</span><span className="flex-1">{m.summary}</span><Status s={m.status} /></li>)}</ul>
        </Panel>
      </div>
    </>
  );
}

/* ================================================================ Interopérabilité */
function InteroperabiliteMain() {
  const { messages, online, setOnline, sync } = useDemo();
  const [sys, setSys] = useState("");
  const systems = [
    { n: "DPI national", d: "Dossier patient partagé — FHIR R4", s: "ok" },
    { n: "DHIS2", d: "Système national d'information sanitaire", s: "ok" },
    { n: "SEN-CSU", d: "Agence de la couverture sanitaire universelle", s: "ok" },
    { n: "IPM", d: "Institutions de prévoyance maladie", s: "ok" },
    { n: "SEN-PNA", d: "Pharmacie nationale d'approvisionnement", s: "ok" },
    { n: "Wave", d: "Paiement mobile", s: "ok" },
    { n: "Orange Money", d: "Paiement mobile", s: "ok" },
    { n: "État civil", d: "Déclaration des naissances et décès", s: "warn" },
  ];
  const list = messages.filter((m) => !sys || m.system === sys);
  const pending = messages.filter((m) => m.status === "En attente").length;
  return (
    <>
      <div className="mb-4 flex justify-end"><label className="flex cursor-pointer items-center gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-sm font-semibold"><input type="checkbox" checked={!online} onChange={(e) => setOnline(!e.target.checked)} className="h-4 w-4" />Simuler une coupure Internet</label></div>
      {!online && <div className="mb-5 rounded-xl border border-warn/40 bg-warn-soft px-4 py-3 text-sm text-warn"><b>Hors ligne :</b> l&apos;hôpital continue de fonctionner normalement. {pending} message(s) en file d&apos;attente seront envoyés automatiquement au retour du réseau. Essayez une consultation ou un paiement en espèces, puis rétablissez la connexion.</div>}
      {online && pending > 0 && <div className="mb-5 flex items-center justify-between rounded-xl border border-info/30 bg-info-soft px-4 py-3 text-sm text-info"><span>{pending} message(s) en attente.</span><Btn sm onClick={sync}>Synchroniser maintenant</Btn></div>}
      <div className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {systems.map((s) => <button key={s.n} onClick={() => setSys(sys === s.n ? "" : s.n)} className={cx("rounded-2xl border bg-surface p-4 text-left shadow-sm transition hover:shadow-md", sys === s.n ? "border-primary ring-2 ring-primary/30" : "border-line")}><div className="flex items-center justify-between"><b>{s.n}</b><span className={cx("h-2.5 w-2.5 rounded-full", !online ? "bg-warn" : s.s === "ok" ? "bg-ok" : "bg-warn")} /></div><div className="mt-1 text-xs text-muted">{s.d}</div><div className="mt-2 text-xs font-semibold">{messages.filter((m) => m.system === s.n).length} échanges</div></button>)}
      </div>
      <Panel title="Journal des échanges" sub={sys ? `Filtré : ${sys}` : "Tous les systèmes"} pad={false}>
        <Table rows={list} pageSize={12} cols={[{ key: "ago", label: "Quand", render: (m) => ago(m.ago), value: (m) => m.ago }, { key: "dir", label: "Sens", render: (m) => m.dir === "out" ? <Badge tone="info">↑ envoyé</Badge> : <Badge tone="violet">↓ reçu</Badge> }, { key: "system", label: "Système", render: (m) => <b>{m.system}</b> }, { key: "resource", label: "Ressource", render: (m) => <span className="font-mono text-xs">{m.resource}</span> }, { key: "summary", label: "Contenu" }, { key: "status", label: "Statut", render: (m) => <Status s={m.status} /> }]} />
      </Panel>
      <Panel title="Normes respectées" className="mt-6"><div className="flex flex-wrap gap-2">{["HL7 FHIR R4", "Profils du DPI national", "DHIS2 Web API (ADX)", "CIM-11", "LOINC", "SNOMED CT (sous-ensemble)", "DICOM / PACS", "ATC / DCI", "OAuth 2 / OpenID Connect", "Loi sénégalaise 2008-12 (CDP)"].map((n) => <Badge key={n} tone="primary">{n}</Badge>)}</div></Panel>
    </>
  );
}

/* ================================================================ Sécurité */
export function Securite() {
  const { role, setRole } = useDemo();
  const [tab, setTab] = useState("roles");
  const perms = ["Identité", "Dossier médical", "Prescription", "Résultats labo", "Facturation", "Caisse", "Stocks", "Pilotage", "Vue nationale"];
  const M: Record<string, string[]> = { direction: ["L", "—", "—", "—", "L", "L", "L", "LE", "L"], medecin: ["L", "LE", "LE", "L", "L", "—", "L", "L", "—"], infirmier: ["L", "LE*", "L", "L", "—", "—", "L", "—", "—"], accueil: ["LE", "—", "—", "—", "LE", "—", "—", "—", "—"], labo: ["L", "L*", "—", "LE", "—", "—", "LE", "—", "—"], pharmacie: ["L", "—", "L", "—", "—", "—", "LE", "—", "—"], caisse: ["L", "—", "—", "—", "L", "LE", "—", "—", "—"], ministere: ["—", "—", "—", "—", "—", "—", "—", "L", "LE"] };
  return (
    <>
      <ModuleHead id="securite" />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi label="Comptes actifs" value="1 146" />
        <Kpi label="Double authentification" value="100 %" hint="pour les profils médicaux" tone="ok" />
        <Kpi label="Accès d'urgence (bris de glace)" value="3" hint="ce mois, tous justifiés" tone="warn" />
        <Kpi label="Sauvegardes vérifiées" value="ce matin 03:00" tone="ok" />
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "roles", label: "Rôles et droits" }, { id: "journal", label: "Journal d'audit" }, { id: "donnees", label: "Protection des données" }, { id: "sessions", label: "Sessions ouvertes" }, { id: "continuite", label: "Sauvegardes et continuité" }, { id: "droits", label: "Droits des patients" }]} />
      <div className="mt-4">
        {tab === "roles" && <Panel title="Matrice des droits" sub="L = lecture, E = écriture, * = limité à ses patients. Changez de rôle en haut de l'écran pour voir l'effet." pad={false}>
          <div className="overflow-x-auto"><table className="w-full text-sm"><thead className="bg-bg/70 text-[11px] uppercase text-muted"><tr><th className="px-4 py-2 text-left">Rôle</th>{perms.map((p) => <th key={p} className="px-2 py-2">{p}</th>)}</tr></thead>
            <tbody className="divide-y divide-line">{ROLES.map((r) => <tr key={r.id} className={cx(role === r.id && "bg-primary-soft/50")}><td className="px-4 py-2"><button onClick={() => setRole(r.id)} className="text-left font-semibold hover:text-primary">{r.label}</button><div className="text-xs text-muted">{r.who}</div></td>{M[r.id].map((v, i) => <td key={i} className="px-2 py-2 text-center"><span className={cx("rounded px-1.5 py-0.5 text-xs font-bold", v === "—" ? "text-muted" : v.startsWith("LE") ? "bg-primary text-white" : "bg-info-soft text-info")}>{v}</span></td>)}</tr>)}</tbody></table></div>
        </Panel>}
        {tab === "journal" && <Panel pad={false}><Table dense pageSize={12} rows={[["Dr Cheikh Fall", "Ouverture du dossier", "Aminata DIOP", "10:24", "192.168.4.21", "ok"], ["Khady Diouf", "Saisie des constantes", "Aminata DIOP", "10:21", "Tablette IDE-07", "ok"], ["Moussa Ndiaye", "Tentative d'ouverture du dossier médical", "Fatou SARR", "10:12", "Accueil-02", "refus"], ["Dr Ibrahima Kane", "Bris de glace — accès d'urgence", "Patient inconnu, box 1", "09:58", "Urgences-01", "alerte"], ["Dr Awa Seck", "Validation de résultats", "12 patients", "09:40", "Labo-03", "ok"], ["admin.si", "Création de compte", "Ndèye Sy (IDE)", "09:02", "SI-01", "ok"], ["inconnu", "5 échecs de connexion", "compte f.diallo", "03:14", "41.82.x.x", "alerte"]].map((r, i) => ({ id: String(i), who: r[0], what: r[1], target: r[2], t: r[3], src: r[4], st: r[5] }))} cols={[{ key: "t", label: "Heure" }, { key: "who", label: "Utilisateur" }, { key: "what", label: "Action" }, { key: "target", label: "Cible" }, { key: "src", label: "Poste" }, { key: "st", label: "", render: (r) => <Badge tone={r.st === "ok" ? "ok" : r.st === "refus" ? "warn" : "danger"}>{r.st === "ok" ? "autorisé" : r.st === "refus" ? "refusé" : "alerte"}</Badge> }]} /></Panel>}
        {tab === "sessions" && <Sessions />}
        {tab === "continuite" && <Continuite />}
        {tab === "droits" && <DroitsPatients />}
        {tab === "donnees" && <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{[["Hébergement souverain", "Données hébergées au Sénégal (datacenter national de Diamniadio), copie chiffrée dans un second site."], ["Chiffrement", "Chiffrement des échanges (TLS 1.3) et des données stockées (AES-256)."], ["Conformité CDP", "Déclaration à la Commission de protection des données personnelles, registre des traitements tenu à jour."], ["Consentement", "Consentement du patient au partage de son dossier, révocable depuis le portail."], ["Traçabilité", "Chaque lecture et modification est journalisée et conservée 10 ans."], ["Continuité", "Fonctionnement hors ligne, sauvegarde quotidienne testée, reprise en moins de 4 heures."]].map(([t, d]) => <Panel key={t} title={t}><p className="text-sm text-muted">{d}</p></Panel>)}</div>}
      </div>
    </>
  );
}

/* ================================================================ Portail patient */
export function Portail() {
  const { patient, toast, labs } = useDemo();
  const p = patient("p1")!;
  const [screen, setScreen] = useState("accueil");
  const lab = labs.find((l) => l.patientId === "p1" && l.status === "Validé");
  return (
    <>
      <ModuleHead id="portail" />
      <div className="grid items-start gap-8 lg:grid-cols-[360px_1fr]">
        <div className="mx-auto w-[340px] rounded-[42px] border-[10px] border-[#17201c] bg-[#17201c] shadow-2xl">
          <div className="overflow-hidden rounded-[32px] bg-bg">
            <div className="bg-primary px-5 pb-6 pt-8 text-white"><div className="text-xs opacity-80">Bonjour</div><div className="text-xl font-bold">{p.firstName} {p.lastName}</div><div className="mt-1 text-xs opacity-80">{p.payer} · {p.coverageRate} %</div></div>
            <div className="min-h-[430px] p-4">
              {screen === "accueil" && <div className="grid grid-cols-2 gap-3">{[["rdv", "📅", "Prendre rendez-vous"], ["resultats", "🧪", "Mes résultats"], ["ordonnances", "💊", "Mes ordonnances"], ["payer", "💳", "Payer une facture"], ["carnet", "💉", "Carnet de vaccination"], ["partage", "🔒", "Qui voit mon dossier"]].map(([k, i, l]) => <button key={k} onClick={() => setScreen(k)} className="rounded-2xl bg-surface p-4 text-left shadow-sm"><div className="text-2xl">{i}</div><div className="mt-2 text-sm font-semibold">{l}</div></button>)}<div className="col-span-2 rounded-2xl bg-info-soft p-3 text-xs text-info">Rappel : rendez-vous de suivi en hématologie le 28/11 à 09:40.</div></div>}
              {screen !== "accueil" && <button onClick={() => setScreen("accueil")} className="mb-3 text-sm font-semibold text-primary">← Retour</button>}
              {screen === "rdv" && <div className="flex flex-col gap-2">{["Médecine interne — mar. 18/11 09:20", "Pédiatrie — mer. 19/11 10:00", "Cardiologie — jeu. 20/11 15:40"].map((c) => <button key={c} onClick={() => { toast("Rendez-vous confirmé, rappel SMS la veille"); setScreen("accueil"); }} className="rounded-xl bg-surface p-3 text-left text-sm shadow-sm">{c}</button>)}</div>}
              {screen === "resultats" && <div className="rounded-xl bg-surface p-3 text-sm shadow-sm"><b>Bilan sanguin</b><br /><span className="text-xs text-muted">{lab ? ago(lab.ago) : "il y a 12 j"} · validé par le laboratoire</span><p className="mt-2">Vos résultats sont disponibles. Votre médecin les a commentés : « Hémoglobine stable, poursuivre le traitement. »</p></div>}
              {screen === "ordonnances" && <div className="rounded-xl bg-surface p-3 text-sm shadow-sm"><b>Ordonnance du 03/11</b><ul className="mt-2 list-disc pl-5"><li>Acide folique 5 mg, 1 par jour</li><li>Paracétamol 500 mg si douleur</li></ul><button className="mt-3 text-xs font-semibold text-primary">Afficher le code pour la pharmacie</button></div>}
              {screen === "payer" && <div className="rounded-xl bg-surface p-3 text-sm shadow-sm"><b>Facture n° 10482</b><br />Reste à payer : <b>{fcfa(2400)}</b><div className="mt-3 grid grid-cols-2 gap-2"><Btn sm onClick={() => { toast("Paiement Wave reçu, reçu envoyé"); setScreen("accueil"); }}>Wave</Btn><Btn sm v="secondary" onClick={() => { toast("Paiement Orange Money reçu"); setScreen("accueil"); }}>Orange Money</Btn></div></div>}
              {screen === "carnet" && <ul className="flex flex-col gap-2 text-sm">{["BCG ✓", "Polio ✓", "Pentavalent ✓", "Rougeole-Rubéole ✓", "Fièvre jaune ✓", "Méningite A ✓", "Covid-19 ✓"].map((v) => <li key={v} className="rounded-xl bg-surface p-2.5 shadow-sm">{v}</li>)}</ul>}
              {screen === "partage" && <div className="flex flex-col gap-2 text-sm"><div className="rounded-xl bg-surface p-3 shadow-sm">Dr Cheikh Fall a ouvert votre dossier aujourd&apos;hui à 10:24.</div><label className="flex items-center justify-between rounded-xl bg-surface p-3 shadow-sm">Partage avec les autres hôpitaux <input type="checkbox" defaultChecked /></label></div>}
            </div>
          </div>
        </div>
        <div className="flex flex-col gap-5">
          <Panel title="Pour le patient"><ul className="grid gap-3 text-sm sm:grid-cols-2">{["Application mobile, site web et USSD #222# pour les téléphones simples", "Langues : français, wolof, pulaar, sérère", "Rendez-vous, résultats, ordonnances, paiement mobile", "Contrôle de qui consulte son dossier"].map((t) => <li key={t} className="rounded-xl bg-bg p-3">✓ {t}</li>)}</ul></Panel>
          <Panel title="Ce que l'hôpital y gagne"><ul className="grid gap-3 text-sm sm:grid-cols-3"><li className="rounded-xl bg-bg p-3"><b className="text-2xl text-primary">−9 pts</b><br />d&apos;absences aux rendez-vous</li><li className="rounded-xl bg-bg p-3"><b className="text-2xl text-primary">−40 %</b><br />d&apos;appels au standard</li><li className="rounded-xl bg-bg p-3"><b className="text-2xl text-primary">+18 %</b><br />de recouvrement</li></ul></Panel>
        </div>
      </div>
    </>
  );
}

/* ================================================================ Référence / contre-référence */
export function Reference() {
  const { patient, toast } = useDemo();
  const [pid, setPid] = useState<string | null>(null);
  const rows = [
    { id: "REF-311", p: "p14", from: "Centre de santé de Thiaroye", to: "Cardiologie", motif: "Insuffisance cardiaque décompensée", status: "Reçue", urgence: "Urgente" },
    { id: "REF-310", p: "p26", from: "Poste de santé de Yeumbeul", to: "Maternité", motif: "Pré-éclampsie à 34 SA", status: "En transfert", urgence: "Vitale" },
    { id: "REF-309", p: "p35", from: "Hôpital de Pikine", to: "Néphrologie", motif: "Insuffisance rénale, mise en dialyse", status: "Acceptée", urgence: "Urgente" },
    { id: "REF-308", p: "p44", from: "Ce service → CS Grand Yoff", to: "Suivi diabète", motif: "Contre-référence après stabilisation", status: "Envoyée", urgence: "Normale" },
    { id: "REF-307", p: "p52", from: "Centre de santé de Rufisque", to: "Pédiatrie", motif: "Paludisme grave chez un enfant de 3 ans", status: "Clôturée", urgence: "Vitale" },
  ];
  return (
    <>
      <ModuleHead id="reference" />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi label="Références reçues ce mois" value="148" />
        <Kpi label="Contre-références renvoyées" value="81 %" delta="+44 points" tone="ok" />
        <Kpi label="Délai d'acceptation" value="22 min" />
        <Kpi label="Transferts en cours" value="1" tone="warn" />
      </div>
      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <Panel title="Références et contre-références" pad={false}><Table rows={rows} cols={[{ key: "id", label: "N°" }, { key: "p", label: "Patient", render: (r) => { const x = patient(r.p); return x ? fullName(x) : ""; } }, { key: "from", label: "Provenance" }, { key: "to", label: "Vers" }, { key: "motif", label: "Motif" }, { key: "urgence", label: "Urgence", render: (r) => <Badge tone={r.urgence === "Vitale" ? "danger" : r.urgence === "Urgente" ? "warn" : "neutral"}>{r.urgence}</Badge> }, { key: "status", label: "Statut", render: (r) => <Status s={r.status} /> }]} /></Panel>
        <Panel title="Nouvelle contre-référence">
          {pid ? <PatientBanner p={patient(pid)!} compact /> : <PatientPicker onPick={(x) => setPid(x.id)} />}
          <div className="mt-3 grid gap-3"><Field label="Structure de destination"><Select><option>Centre de santé de Grand Yoff</option><option>Centre de santé de Pikine</option><option>Poste de santé de la Médina</option></Select></Field><Field label="Résumé et conduite à tenir"><Textarea defaultValue="Patient stabilisé. Poursuivre le traitement prescrit, contrôle de la glycémie dans 15 jours." /></Field><Btn disabled={!pid} onClick={() => { toast("Contre-référence envoyée : la structure reçoit le résumé dans son dossier"); setPid(null); }}>Envoyer</Btn></div>
        </Panel>
      </div>
    </>
  );
}

/* ================================================================ Stocks */
export function Stocks() {
  const { stock, restock, toast } = useDemo();
  const cats = [{ label: "Médicaments", value: 61 }, { label: "Consommables médicaux", value: 22 }, { label: "Réactifs de laboratoire", value: 9 }, { label: "Linge et hôtellerie", value: 5 }, { label: "Fournitures de bureau", value: 3 }];
  const mags = [{ n: "Magasin central", v: 184 }, { n: "Pharmacie hospitalière", v: 96 }, { n: "Bloc opératoire", v: 41 }, { n: "Urgences", v: 18 }, { n: "Laboratoire", v: 27 }];
  const low = stock.filter((d) => d.stock <= d.min);
  return (
    <>
      <ModuleHead id="stocks" />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi label="Valeur totale des stocks" value="366 M FCFA" />
        <Kpi label="Articles sous le seuil" value={low.length} tone="danger" />
        <Kpi label="Rotation moyenne" value="41 jours" />
        <Kpi label="Écart d'inventaire" value="0,4 %" tone="ok" hint="dernier inventaire tournant" />
      </div>
      <div className="grid gap-6 xl:grid-cols-3">
        <Panel title="Valeur par magasin (M FCFA)"><HBars items={mags.map((m) => ({ label: m.n, value: m.v }))} unit=" M" /></Panel>
        <Panel title="Répartition par famille (%)"><HBars items={cats} unit=" %" max={100} /></Panel>
        <Panel title="Réapprovisionnement suggéré">
          <ul className="flex flex-col gap-2 text-sm">{low.map((d) => <li key={d.code} className="flex items-center justify-between gap-2 rounded-lg bg-bg px-3 py-2"><span><b>{d.name}</b><br /><span className="text-xs text-danger">{d.stock} en stock · seuil {d.min}</span></span><Btn sm v="soft" onClick={() => { restock(d.code, d.min * 3); toast(`Bon de commande émis : ${d.min * 3} × ${d.name}`); }}>Commander {d.min * 3}</Btn></li>)}{low.length === 0 && <li className="text-muted">Aucun article sous le seuil.</li>}</ul>
        </Panel>
        <Panel title="Consommation mensuelle (M FCFA)" className="xl:col-span-3"><Bars values={SERIES.recettes.map((v) => Math.round(v * 0.28))} labels={MONTHS} highlightLast /></Panel>
      </div>
    </>
  );
}
export const _p = [Link, Input, Lines, DRUGS];

export function VueNationale() {
  const [tab, setTab] = useState("main");
  return (
    <>
      <ModuleHead id="vue-nationale" />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "main", label: "Carte et comparaison" }, { id: "epi", label: "Épidémies" }, { id: "cap", label: "Capacités" }, { id: "rup", label: "Ruptures" }]} />
      <div className="mt-5">{tab === "epi" ? <Epidemies /> : tab === "cap" ? <Capacites /> : tab === "rup" ? <RupturesNat /> : <VueNationaleMain />}</div>
    </>
  );
}

export function Interoperabilite() {
  const [tab, setTab] = useState("main");
  return (
    <>
      <ModuleHead id="interoperabilite" />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "main", label: "Échanges" }, { id: "api", label: "Services d'échange (API)" }, { id: "term", label: "Référentiels" }]} />
      <div className="mt-5">{tab === "api" ? <ApiCatalogue /> : tab === "term" ? <Terminologies /> : <InteroperabiliteMain />}</div>
    </>
  );
}

export function RapportsNationaux() {
  const [tab, setTab] = useState("main");
  return (
    <>
      <ModuleHead id="rapports-nationaux" />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "main", label: "Rapports" }, { id: "idsr", label: "Surveillance hebdomadaire" }]} />
      <div className="mt-5">{tab === "idsr" ? <IdsrHebdo /> : <RapportsNationauxMain />}</div>
    </>
  );
}
