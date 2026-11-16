"use client";
import { useState } from "react";
import { MONTHS, fullName } from "../data";
import { useDemo } from "../store";
import { Badge, Bars, Btn, Field, HBars, Input, KV, Kpi, Panel, Progress, Select, Status, Table, Textarea, cx } from "../ui";
import { PatientBanner, PatientPicker } from "./common";
import { printDoc } from "./finance";

/* ================================================================ Consultations : documents et courriers */
const DOCS = ["Certificat médical", "Arrêt de travail", "Certificat de bonne santé (emploi, école, sport)", "Certificat de visite prénuptiale", "Lettre à un confrère", "Bon d'examen complémentaire"];
export function DocsMedicaux() {
  const { patient, toast } = useDemo();
  const [pid, setPid] = useState("p1");
  const [type, setType] = useState(DOCS[1]);
  const [jours, setJours] = useState(5);
  const [txt, setTxt] = useState("Patiente suivie pour une crise drépanocytaire avec paludisme confirmé, actuellement sous traitement.");
  const p = patient(pid)!;
  return (
    <div className="grid gap-6 xl:grid-cols-[380px_1fr]">
      <Panel title="Document à produire">
        <PatientPicker onPick={(x) => setPid(x.id)} /><div className="mt-3"><PatientBanner p={p} compact /></div>
        <div className="mt-4 grid gap-3"><Field label="Type de document"><Select value={type} onChange={(e) => setType(e.target.value)}>{DOCS.map((d) => <option key={d}>{d}</option>)}</Select></Field>
          {type === "Arrêt de travail" && <Field label="Nombre de jours"><Input type="number" value={jours} onChange={(e) => setJours(Number(e.target.value))} /></Field>}
          <Field label="Texte"><Textarea value={txt} onChange={(e) => setTxt(e.target.value)} /></Field></div>
        <div className="mt-4 flex gap-2"><Btn onClick={printDoc}>🖨 Imprimer</Btn><Btn v="secondary" onClick={() => toast("Document signé électroniquement, versé au dossier et envoyé sur le portail du patient")}>Signer et envoyer</Btn></div>
      </Panel>
      <div className="demo-doc rounded-xl border border-line bg-white p-8 text-sm leading-relaxed">
        <div className="flex justify-between border-b-2 border-primary pb-3"><div><b className="text-primary">Centre hospitalier de démonstration</b><br /><span className="text-xs text-muted">Service de médecine interne · Tél. 33 800 00 00</span></div><div className="text-right text-xs">Dakar, le 16/11/2026</div></div>
        <h3 className="my-5 text-center text-lg font-black uppercase">{type}</h3>
        {type.startsWith("Lettre") ? <p>Cher confrère,<br /><br />Je vous adresse {p.sex === "F" ? "Mme" : "M."} <b>{fullName(p)}</b>, {p.age} ans. {txt}<br /><br />Je vous remercie de votre avis et reste à votre disposition.<br /><br />Bien confraternellement.</p>
          : <p>Je soussigné, Dr Cheikh FALL, certifie avoir examiné ce jour {p.sex === "F" ? "Mme" : "M."} <b>{fullName(p)}</b>, né(e) le {p.birth.split("-").reverse().join("/")}.<br /><br />{type === "Arrêt de travail" ? <>Son état de santé nécessite un arrêt de travail de <b>{jours} jours</b>, du 16/11/2026 au {String(16 + jours - 1).padStart(2, "0")}/11/2026 inclus.</> : type.startsWith("Certificat de bonne") ? <>L&apos;examen ne révèle aucune contre-indication à l&apos;activité demandée.</> : txt}<br /><br />Certificat établi à la demande de l&apos;intéressé(e) et remis en main propre pour servir et valoir ce que de droit.</p>}
        <div className="mt-8 text-right"><b>Dr Cheikh FALL</b><br /><span className="text-xs text-muted">Médecin interniste · signature électronique</span></div>
        <div className="mt-6 border-t border-line pt-2 text-[10px] text-muted">Code de vérification : CHD-{p.ipp.slice(-5)}-1611 · authenticité vérifiable en ligne</div>
      </div>
    </div>
  );
}
export function ConsultStats() {
  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <Panel title="Motifs de consultation (ce mois)"><HBars items={[{ label: "Paludisme et fièvre", value: 612 }, { label: "Hypertension et suivi cardiaque", value: 488 }, { label: "Diabète", value: 301 }, { label: "Infections respiratoires", value: 276 }, { label: "Suivi de grossesse", value: 254 }, { label: "Douleurs abdominales", value: 198 }]} /></Panel>
      <Panel title="Durée moyenne d'une consultation (minutes)"><Bars values={[19, 18, 18, 17, 16, 16, 15, 15, 14, 14, 14, 13]} labels={MONTHS} highlightLast /><p className="mt-2 text-xs text-muted">Moins de temps passé à écrire, plus de temps avec le patient.</p></Panel>
    </div>
  );
}

/* ================================================================ Circuit du médicament : perfusions et médicaments à risque */
export function Perfusions() {
  const [f, setF] = useState({ vol: 500, h: 8, goutte: 20 });
  const mlh = Math.round(f.vol / f.h);
  const gtt = Math.round((f.vol * f.goutte) / (f.h * 60));
  const [dose, setDose] = useState({ poids: 70, debit: 0.3, conc: 8 });
  const mlhNor = +((dose.debit * dose.poids * 60) / (dose.conc * 1000 / 50)).toFixed(1);
  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <Panel title="Débit d'une perfusion"><div className="grid grid-cols-3 gap-3"><Field label="Volume (ml)"><Input type="number" value={f.vol} onChange={(e) => setF({ ...f, vol: Number(e.target.value) })} /></Field><Field label="Durée (heures)"><Input type="number" value={f.h} onChange={(e) => setF({ ...f, h: Number(e.target.value) })} /></Field><Field label="Perfuseur (gouttes/ml)"><Select value={f.goutte} onChange={(e) => setF({ ...f, goutte: Number(e.target.value) })}><option value={20}>20 (standard)</option><option value={60}>60 (pédiatrique)</option></Select></Field></div><div className="mt-4 grid grid-cols-2 gap-3 text-center"><div className="rounded-xl bg-primary-soft p-3"><div className="text-xs text-muted">Débit</div><b className="text-2xl text-primary">{mlh} ml/h</b></div><div className="rounded-xl bg-primary-soft p-3"><div className="text-xs text-muted">Gouttes par minute</div><b className="text-2xl text-primary">{gtt}</b></div></div></Panel>
      <Panel title="Pousse-seringue : noradrénaline" sub="Seringue de 8 mg dans 50 ml"><div className="grid grid-cols-2 gap-3"><Field label="Poids (kg)"><Input type="number" value={dose.poids} onChange={(e) => setDose({ ...dose, poids: Number(e.target.value) })} /></Field><Field label="Dose prescrite (µg/kg/min)"><Input type="number" step="0.05" value={dose.debit} onChange={(e) => setDose({ ...dose, debit: Number(e.target.value) })} /></Field></div><div className="mt-4 rounded-xl bg-primary-soft p-3 text-center"><div className="text-xs text-muted">Vitesse du pousse-seringue</div><b className="text-2xl text-primary">{String(mlhNor).replace(".", ",")} ml/h</b></div><p className="mt-2 text-xs text-muted">Calcul d&apos;aide, vérifié par une seconde infirmière avant le démarrage.</p></Panel>
    </div>
  );
}
export function MedRisque() {
  const { toast } = useDemo();
  const [list, setList] = useState([["Insuline rapide 10 UI", "Lit 5 · Modou GUEYE", "07:30", "En attente"], ["Héparine 5 000 UI", "Lit 9 · Ibrahima BA", "08:00", "En attente"], ["Chlorure de potassium IV", "Lit 3 · Fatou SARR", "09:00", "En attente"], ["Morphine 5 mg", "Lit 11 · Coumba FAYE", "06:00", "Vérifié"]].map((r, i) => ({ id: String(i), m: r[0], p: r[1], h: r[2], st: r[3], v1: r[3] === "Vérifié", v2: r[3] === "Vérifié" })));
  return (
    <Panel pad={false} title="Médicaments à haut risque : double vérification" sub="Deux soignants valident chacun avant l'administration (insuline, anticoagulants, potassium, morphiniques)">
      <Table rows={list} cols={[{ key: "m", label: "Médicament", render: (x) => <b>{x.m}</b> }, { key: "p", label: "Patient" }, { key: "h", label: "Heure" }, { key: "v", label: "Vérifications", render: (x) => <span className="flex gap-1"><button onClick={() => setList(list.map((y) => (y.id === x.id ? { ...y, v1: true } : y)))} className={cx("rounded-md border px-2 py-1 text-xs", x.v1 ? "border-ok bg-ok text-white" : "border-line")}>1re · Khady Diouf</button><button disabled={!x.v1} onClick={() => setList(list.map((y) => (y.id === x.id ? { ...y, v2: true } : y)))} className={cx("rounded-md border px-2 py-1 text-xs", x.v2 ? "border-ok bg-ok text-white" : "border-line disabled:opacity-40")}>2e · Ousmane Faye</button></span> }, { key: "a", label: "", render: (x) => x.st === "Vérifié" ? <Badge tone="ok">administré</Badge> : <Btn sm disabled={!x.v1 || !x.v2} onClick={() => { setList(list.map((y) => (y.id === x.id ? { ...y, st: "Vérifié" } : y))); toast("Administration tracée avec les deux vérificateurs"); }}>Administrer</Btn> }]} />
    </Panel>
  );
}

/* ================================================================ Interopérabilité : API, terminologies, structures */
export function ApiCatalogue() {
  const rows = [["Patient", "FHIR R4", "Identité, NIN, couverture", "DPI national, SEN-CSU", "2,1 M"], ["Encounter", "FHIR R4", "Consultations, séjours", "DPI national, DHIS2", "640 k"], ["Observation", "FHIR R4", "Résultats, constantes", "DPI national", "3,8 M"], ["MedicationRequest", "FHIR R4", "Ordonnances", "Pharmacies, DPI national", "910 k"], ["Claim / ClaimResponse", "FHIR R4", "Demandes de remboursement", "SEN-CSU, IPM, assureurs", "220 k"], ["dataValueSets", "DHIS2 API", "Indicateurs agrégés", "DHIS2 national", "4 200"], ["ImagingStudy", "DICOMweb", "Images médicales", "PACS, téléradiologie", "88 k"]].map((r, i) => ({ id: String(i), res: r[0], std: r[1], c: r[2], who: r[3], n: r[4] }));
  return <Panel pad={false} title="Services d'échange publiés" sub="Documentés, sécurisés (OAuth 2), ouverts aux éditeurs agréés par le Ministère"><Table rows={rows} cols={[{ key: "res", label: "Ressource", render: (x) => <b className="font-mono">{x.res}</b> }, { key: "std", label: "Norme", render: (x) => <Badge tone="info">{x.std}</Badge> }, { key: "c", label: "Contenu" }, { key: "who", label: "Utilisée par" }, { key: "n", label: "Échanges / mois", align: "right" }]} /></Panel>;
}
export function Terminologies() {
  const rows = [["Diagnostics", "CIM-11 (OMS)", "Libellés locaux du médecin", "98 %"], ["Examens de laboratoire", "LOINC", "Codes des automates", "100 %"], ["Médicaments", "ATC / DCI", "Liste nationale des médicaments essentiels", "100 %"], ["Actes", "Nomenclature nationale", "Catalogue de l'hôpital", "96 %"], ["Établissements", "Répertoire national des structures", "Code interne", "100 %"]].map((r, i) => ({ id: String(i), d: r[0], ref: r[1], loc: r[2], m: r[3] }));
  return <Panel pad={false} title="Correspondance avec les référentiels nationaux et internationaux" sub="Indispensable pour que les données de tous les hôpitaux soient comparables"><Table rows={rows} cols={[{ key: "d", label: "Domaine", render: (x) => <b>{x.d}</b> }, { key: "ref", label: "Référentiel" }, { key: "loc", label: "Codes locaux reliés" }, { key: "m", label: "Taux de correspondance", render: (x) => <div className="w-32"><div className="text-xs">{x.m}</div><Progress value={Number(x.m.replace(" %", ""))} tone="ok" /></div> }]} /></Panel>;
}

/* ================================================================ Rapports nationaux : surveillance hebdomadaire */
export function IdsrHebdo() {
  const { dhis2Send, toast } = useDemo();
  const [v, setV] = useState<Record<string, number>>({ "Paludisme confirmé": 148, "Rougeole (suspicion)": 1, "Méningite (suspicion)": 0, "Diarrhée sanglante": 3, "Choléra (suspicion)": 0, "Fièvre jaune (suspicion)": 0, "Paralysie flasque aiguë": 0, "Décès maternels": 0 });
  const [sent, setSent] = useState(false);
  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
      <Panel title="Surveillance hebdomadaire — semaine 46" sub="Pré-rempli à partir des diagnostics codés dans les dossiers ; le point focal vérifie et valide">
        <div className="grid gap-3 sm:grid-cols-2">{Object.entries(v).map(([k, n]) => <Field key={k} label={k}><Input type="number" value={n} onChange={(e) => setV({ ...v, [k]: Number(e.target.value) })} className={cx(n > 0 && /Rougeole|Méningite|Choléra|Fièvre jaune|Paralysie/.test(k) && "border-danger font-bold text-danger")} /></Field>)}</div>
        {v["Rougeole (suspicion)"] > 0 && <div className="mt-3 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">⚠ Cas suspect de rougeole : notification immédiate au district et prélèvement pour confirmation.</div>}
        <Btn className="mt-4" disabled={sent} onClick={() => { dhis2Send(); setSent(true); toast("Rapport hebdomadaire validé et envoyé à DHIS2"); }}>{sent ? "✓ Envoyé" : "Valider et envoyer à DHIS2"}</Btn>
      </Panel>
      <Panel title="Historique des envois"><ul className="flex flex-col gap-2 text-sm">{["S45 — envoyé le 10/11 (à temps)", "S44 — envoyé le 03/11 (à temps)", "S43 — envoyé le 28/10 (1 jour de retard)", "S42 — envoyé le 20/10 (à temps)"].map((x) => <li key={x} className={cx("rounded-lg px-3 py-2", x.includes("retard") ? "bg-warn-soft text-warn" : "bg-ok-soft text-ok")}>{x}</li>)}</ul></Panel>
    </div>
  );
}

/* ================================================================ Gratuités : justificatifs et arriérés */
export function Justificatifs() {
  const { invoices, patient, toast } = useDemo();
  const free = invoices.filter((i) => i.payer.startsWith("État")).slice(0, 10);
  const [ok, setOk] = useState<Record<string, boolean>>({});
  return (
    <Panel pad={false} title="Contrôle des justificatifs avant la demande de remboursement" sub="Âge vérifié, pièce d'identité, ordonnance, signature">
      <Table rows={free} empty="Aucune prestation gratuite." cols={[{ key: "number", label: "Facture", render: (i) => <b>{i.number}</b> }, { key: "p", label: "Bénéficiaire", render: (i) => { const x = patient(i.patientId); return x ? `${fullName(x)} (${x.age} ans)` : ""; } }, { key: "payer", label: "Politique" }, { key: "chk", label: "Pièces", render: (i) => { const x = patient(i.patientId); const ageOk = i.payer.includes("Sésame") ? (x?.age ?? 0) >= 60 : true; return <span className="flex flex-wrap gap-1"><Badge tone={ageOk ? "ok" : "danger"}>{ageOk ? "✓" : "✗"} âge</Badge><Badge tone={x?.nin ? "ok" : "warn"}>{x?.nin ? "✓" : "✗"} identité</Badge><Badge tone="ok">✓ ordonnance</Badge></span>; } }, { key: "a", label: "", render: (i) => ok[i.id] ? <Badge tone="ok">validé</Badge> : <Btn sm v="soft" onClick={() => { setOk({ ...ok, [i.id]: true }); toast("Dossier validé pour la demande de remboursement à l'État"); }}>Valider</Btn> }]} />
    </Panel>
  );
}
export function Arrieres() {
  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <Panel title="Arriérés de l'État par politique (M FCFA)"><HBars items={[{ label: "Plan Sésame", value: 22.2, tone: "danger" }, { label: "Césarienne gratuite", value: 9.1, tone: "warn" }, { label: "Dialyse", value: 6.4, tone: "warn" }, { label: "Enfants de moins de 5 ans", value: 4.3 }]} unit=" M" /></Panel>
      <Panel title="Ancienneté des arriérés"><KV items={[["Moins de 90 jours", "18,6 M FCFA"], ["De 90 à 180 jours", "15,2 M FCFA"], ["Plus de 180 jours", "8,2 M FCFA"], ["Total", <b key="t">42,0 M FCFA</b>]]} /><p className="mt-3 text-xs text-muted">Un état certifié par politique est généré chaque trimestre pour la négociation avec le Ministère des Finances.</p></Panel>
    </div>
  );
}
export const _d8 = [Kpi, Status];
