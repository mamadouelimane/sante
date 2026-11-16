"use client";
import { useState } from "react";
import { MONTHS, REGIONS, SERVICES, fullName } from "../data";
import { fcfa, useDemo } from "../store";
import { Badge, Bars, Btn, Field, HBars, Input, KV, Kpi, Lines, Panel, Progress, Select, Status, Table, cx } from "../ui";
import { PatientBanner, PatientPicker } from "./common";
import { printDoc } from "./finance";

/* ================================================================ Admission : pré-admissions et bracelets */
export function PreAdmissions() {
  const { patients, admit, toast } = useDemo();
  const [list, setList] = useState(patients.slice(60, 65).map((p, i) => ({ id: p.id, p, date: ["17/11", "17/11", "18/11", "19/11", "20/11"][i], acte: ["Cholécystectomie", "Cure de hernie", "Césarienne programmée", "Thyroïdectomie", "Bilan de diabète"][i], svc: (["chir", "chir", "gyn", "chir", "med"] as const)[i], docs: [true, true, false, true, true], caution: [true, false, true, true, false][i], consent: [true, true, true, false, true][i], done: false })));
  return (
    <Panel pad={false} title="Pré-admissions des jours à venir" sub="Tout est préparé avant le jour J : le patient ne passe pas par la file d'attente">
      <Table rows={list} cols={[{ key: "p", label: "Patient", render: (x) => <b>{fullName(x.p)}</b> }, { key: "date", label: "Entrée prévue" }, { key: "acte", label: "Motif" }, { key: "chk", label: "Dossier", render: (x) => <span className="flex flex-wrap gap-1"><Badge tone={x.docs[0] ? "ok" : "warn"}>{x.docs[0] ? "✓" : "✗"} droits vérifiés</Badge><Badge tone={x.caution ? "ok" : "warn"}>{x.caution ? "✓" : "✗"} caution</Badge><Badge tone={x.consent ? "ok" : "warn"}>{x.consent ? "✓" : "✗"} consentement</Badge></span> },
        { key: "a", label: "", render: (x) => x.done ? <Badge tone="ok">admis</Badge> : <span className="flex gap-1">{!x.caution && <Btn sm v="soft" onClick={() => { setList(list.map((y) => (y.id === x.id ? { ...y, caution: true } : y))); toast("Lien de paiement de la caution envoyé par SMS (Wave / Orange Money)"); }}>Caution</Btn>}{!x.consent && <Btn sm v="soft" onClick={() => { setList(list.map((y) => (y.id === x.id ? { ...y, consent: true } : y))); toast("Consentement signé sur tablette"); }}>Consentement</Btn>}<Btn sm disabled={!x.caution || !x.consent} onClick={() => { const b = admit(x.id, x.svc); setList(list.map((y) => (y.id === x.id ? { ...y, done: true } : y))); toast(b ? `Admis : lit ${b.number} attribué` : "Plus de lit libre dans ce service"); }}>Admettre</Btn></span> }]} />
    </Panel>
  );
}
export function Bracelet() {
  const { patient } = useDemo();
  const [pid, setPid] = useState("p1");
  const p = patient(pid)!;
  return (
    <div className="grid gap-6 xl:grid-cols-[380px_1fr]">
      <Panel title="Patient"><PatientPicker onPick={(x) => setPid(x.id)} /><div className="mt-3"><PatientBanner p={p} compact /></div><Btn className="mt-4" onClick={printDoc}>🖨 Imprimer le bracelet et les étiquettes</Btn></Panel>
      <div className="demo-doc flex flex-col gap-4">
        <div className="flex items-center gap-4 rounded-full border-2 border-line bg-white px-6 py-3 shadow-sm">
          <div className="min-w-0 flex-1"><b>{p.lastName.toUpperCase()} {p.firstName}</b><div className="text-xs">né(e) le {p.birth.split("-").reverse().join("/")} · {p.sex} · IPP {p.ipp}</div></div>
          {p.allergies.length > 0 && <span className="rounded-full bg-danger px-3 py-1 text-xs font-bold text-white">ALLERGIE : {p.allergies.join(", ")}</span>}
          <div className="flex h-10 items-end gap-[2px]">{p.ipp.split("").concat(p.ipp.split("")).map((c, i) => <span key={i} className="bg-black" style={{ width: (c.charCodeAt(0) % 3) + 1, height: "100%" }} />)}</div>
        </div>
        <div className="grid grid-cols-3 gap-2">{[1, 2, 3, 4, 5, 6].map((k) => <div key={k} className="rounded border border-dashed border-line bg-white p-2 font-mono text-[10px]"><b>{p.lastName.toUpperCase()} {p.firstName}</b><br />{p.ipp} · {p.birth.slice(0, 4)}<div className="mt-1 flex h-5 items-end gap-[1px]">{p.ipp.split("").map((c, i) => <span key={i} className="bg-black" style={{ width: (c.charCodeAt(0) % 2) + 1, height: "100%" }} />)}</div></div>)}</div>
        <p className="text-xs text-muted">Le bracelet est scanné à chaque soin, chaque prélèvement et chaque administration de médicament.</p>
      </div>
    </div>
  );
}

/* ================================================================ Lits : demandes, nettoyage, prévisions */
export function DemandesLits() {
  const { beds, patient, er, setBed, toast } = useDemo();
  const waiting = er.filter((e) => e.status === "Observation" || e.status === "En soins").slice(0, 5);
  const [done, setDone] = useState<string[]>([]);
  return (
    <Panel pad={false} title="Patients des urgences en attente d'un lit" sub="Le logiciel propose le lit libre le plus adapté">
      <Table rows={waiting} empty="Aucune demande." cols={[{ key: "p", label: "Patient", render: (x) => { const y = patient(x.patientId); return y ? <b>{fullName(y)}</b> : ""; } }, { key: "c", label: "Motif", render: (x) => x.complaint }, { key: "svc", label: "Service demandé", render: (x) => x.triage <= 2 ? "Réanimation" : "Médecine interne" }, { key: "lit", label: "Lit proposé", render: (x) => { const b = beds.find((y) => y.status === "Libre" && y.service === (x.triage <= 2 ? "rea" : "med")); return b ? <Badge tone="ok">{SERVICES.find((s) => s.id === b.service)?.name} · lit {b.number}</Badge> : <Badge tone="danger">aucun lit libre</Badge>; } },
        { key: "a", label: "", render: (x) => done.includes(x.id) ? <Badge tone="ok">lit réservé</Badge> : <Btn sm onClick={() => { const b = beds.find((y) => y.status === "Libre" && y.service === (x.triage <= 2 ? "rea" : "med")); if (b) { setBed(b.id, "Bloqué"); setDone([...done, x.id]); toast(`Lit ${b.number} réservé : le service est prévenu, brancardier demandé`); } else toast("Aucun lit libre : proposition de transfert vers un autre hôpital", "warn"); }}>Réserver</Btn> }]} />
    </Panel>
  );
}
export function Nettoyage() {
  const { beds, setBed, toast } = useDemo();
  const list = beds.filter((b) => b.status === "Nettoyage");
  const [agent, setAgent] = useState<Record<string, string>>({});
  return (
    <Panel pad={false} title="Lits en attente de nettoyage" sub="Délai moyen entre la sortie et la remise à disposition : 47 min">
      <Table rows={list} empty="Aucun lit en nettoyage." cols={[{ key: "s", label: "Service", render: (b) => SERVICES.find((s) => s.id === b.service)?.name }, { key: "n", label: "Lit", render: (b) => <b>{b.room} · lit {b.number}</b> }, { key: "ag", label: "Agent", render: (b) => <Select className="w-44" value={agent[b.id] ?? ""} onChange={(e) => setAgent({ ...agent, [b.id]: e.target.value })}><option value="">Affecter…</option>{["Astou NDIAYE", "Modou FAYE", "Bineta SARR"].map((a) => <option key={a}>{a}</option>)}</Select> }, { key: "a", label: "", render: (b) => <Btn sm disabled={!agent[b.id]} onClick={() => { setBed(b.id, "Libre"); toast(`Lit ${b.number} nettoyé par ${agent[b.id]} et remis à disposition`); }}>Nettoyage terminé</Btn> }]} />
    </Panel>
  );
}
export function PrevisionsLits() {
  const D = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];
  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <Panel title="Occupation prévue sur 7 jours (%)"><Lines labels={D} series={[{ name: "Médecine", values: [94, 96, 98, 95, 91, 88, 90] }, { name: "Chirurgie", values: [78, 85, 88, 84, 80, 62, 60] }, { name: "Maternité", values: [82, 80, 84, 86, 83, 81, 85] }]} refLine={{ value: 95, label: "saturation" }} /></Panel>
      <Panel title="Ce que prévoit le logiciel"><ul className="flex flex-col gap-2 text-sm"><li className="rounded-xl bg-danger-soft px-3 py-2 text-danger">Médecine saturée mercredi : 3 sorties à anticiper mardi</li><li className="rounded-xl bg-warn-soft px-3 py-2 text-warn">Chirurgie : 6 interventions programmées mercredi, prévoir 4 lits</li><li className="rounded-xl bg-ok-soft px-3 py-2 text-ok">Week-end : capacité disponible pour les urgences</li></ul><p className="mt-3 text-xs text-muted">Calcul à partir des sorties prévues, des interventions programmées et de l&apos;historique des admissions.</p></Panel>
    </div>
  );
}

/* ================================================================ Pharmacie : préparations, vente externe, pharmacovigilance */
export function Preparations() {
  const { toast } = useDemo();
  const [list, setList] = useState([["PR-091", "Chimiothérapie — cyclophosphamide", "Coumba DIOUF", "Oncologie", "À préparer"], ["PR-092", "Sirop de paracétamol pédiatrique (dose adaptée au poids)", "Fatou NDIAYE, 9 ans", "Pédiatrie", "Préparé"], ["PR-093", "Nutrition parentérale", "Moussa SOW", "Réanimation", "À préparer"]].map((r) => ({ id: r[0], prep: r[1], p: r[2], svc: r[3], st: r[4] })));
  const FL = ["À préparer", "Préparé", "Contrôlé", "Délivré"];
  return <Panel pad={false} title="Préparations magistrales et chimiothérapies" sub="Double contrôle obligatoire : le préparateur prépare, le pharmacien contrôle"><Table rows={list} cols={[{ key: "id", label: "N°", render: (x) => <b>{x.id}</b> }, { key: "prep", label: "Préparation" }, { key: "p", label: "Patient" }, { key: "svc", label: "Service" }, { key: "st", label: "Étape", render: (x) => <Status s={x.st === "Délivré" ? "Livrée" : x.st === "Contrôlé" ? "Validée" : x.st === "Préparé" ? "En cours" : "À envoyer"} /> }, { key: "a", label: "", render: (x) => FL.indexOf(x.st) < 3 ? <Btn sm v="soft" onClick={() => { const n = FL[FL.indexOf(x.st) + 1]; setList(list.map((y) => (y.id === x.id ? { ...y, st: n } : y))); toast(`${x.id} : ${n}${n === "Contrôlé" ? " par le pharmacien (double contrôle tracé)" : ""}`); }}>→ {FL[FL.indexOf(x.st) + 1]}</Btn> : <Badge tone="ok">délivré</Badge> }]} /></Panel>;
}
export function VenteExterne() {
  const { stock, toast } = useDemo();
  const [cart, setCart] = useState<Record<string, number>>({ AML: 2, MET: 2 });
  const total = Object.entries(cart).reduce((a, [c, q]) => a + (stock.find((d) => d.code === c)?.price ?? 0) * 30 * q, 0);
  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
      <Panel title="Vente aux patients externes (ordonnance d'un autre médecin)"><ul className="divide-y divide-line">{stock.filter((d) => d.price > 0).slice(0, 10).map((d) => <li key={d.code} className="flex items-center justify-between py-2 text-sm"><span><b>{d.name}</b> <span className="text-xs text-muted">boîte de 30 · {fcfa(d.price * 30)}</span></span><span className="flex items-center gap-2"><Btn sm v="secondary" onClick={() => setCart({ ...cart, [d.code]: Math.max(0, (cart[d.code] ?? 0) - 1) })}>−</Btn><b className="w-6 text-center">{cart[d.code] ?? 0}</b><Btn sm v="secondary" onClick={() => setCart({ ...cart, [d.code]: (cart[d.code] ?? 0) + 1 })}>+</Btn></span></li>)}</ul></Panel>
      <Panel title="Panier"><KV items={Object.entries(cart).filter(([, q]) => q).map(([c, q]) => [stock.find((d) => d.code === c)?.name ?? c, `${q} boîte(s)`])} /><div className="mt-3 flex justify-between text-lg"><span>Total</span><b className="text-primary">{fcfa(total)}</b></div><div className="mt-3 grid grid-cols-2 gap-2"><Btn disabled={!total} onClick={() => { setCart({}); toast(`Vente encaissée par Wave : ${fcfa(total)}, ticket remis`); }}>Wave</Btn><Btn v="secondary" disabled={!total} onClick={() => { setCart({}); toast(`Vente encaissée en espèces : ${fcfa(total)}`); }}>Espèces</Btn></div><p className="mt-3 text-xs text-muted">Médicaments essentiels génériques au prix public fixé, disponibles même la nuit.</p></Panel>
    </div>
  );
}
export function Pharmacovigilance() {
  const { toast } = useDemo();
  const [list, setList] = useState([["PV-031", "Éruption cutanée", "Amoxicilline 500 mg", "Femme, 34 ans", "Non grave", "Transmise"], ["PV-032", "Hypoglycémie", "Insuline", "Homme, 61 ans", "Grave", "Transmise"], ["PV-033", "Nausées importantes", "Artéméther-luméfantrine", "Homme, 22 ans", "Non grave", "À transmettre"]].map((r) => ({ id: r[0], e: r[1], m: r[2], p: r[3], g: r[4], st: r[5] })));
  return <Panel pad={false} title="Déclarations d'effets indésirables des médicaments" sub="Transmises au centre national de pharmacovigilance"><Table rows={list} cols={[{ key: "id", label: "N°", render: (x) => <b>{x.id}</b> }, { key: "e", label: "Effet" }, { key: "m", label: "Médicament suspecté" }, { key: "p", label: "Patient" }, { key: "g", label: "Gravité", render: (x) => <Badge tone={x.g === "Grave" ? "danger" : "neutral"}>{x.g}</Badge> }, { key: "st", label: "", render: (x) => x.st === "À transmettre" ? <Btn sm onClick={() => { setList(list.map((y) => (y.id === x.id ? { ...y, st: "Transmise" } : y))); toast("Déclaration transmise au centre national de pharmacovigilance"); }}>Transmettre</Btn> : <Badge tone="ok">transmise</Badge> }]} /></Panel>;
}

/* ================================================================ Vue nationale : épidémies, capacités, ruptures */
export function Epidemies() {
  const { toast } = useDemo();
  const rows = [["Rougeole", "Kolda", 14, 5, "Épidémie"], ["Paludisme", "Kédougou", 412, 300, "Épidémie"], ["Méningite", "Tambacounda", 2, 5, "Surveillance"], ["Choléra", "Dakar", 0, 1, "Normal"], ["Dengue", "Thiès", 3, 5, "Surveillance"], ["Fièvre jaune (suspicion)", "Kaffrine", 1, 1, "Alerte"]].map((r, i) => ({ id: String(i), m: r[0] as string, d: r[1] as string, n: r[2] as number, s: r[3] as number, st: r[4] as string }));
  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_420px]">
      <Panel pad={false} title="Maladies à déclaration obligatoire — semaine 46" sub="Cas remontés automatiquement par les hôpitaux, comparés au seuil d'alerte"><Table rows={rows} cols={[{ key: "m", label: "Maladie", render: (x) => <b>{x.m}</b> }, { key: "d", label: "District / région" }, { key: "n", label: "Cas", align: "right" }, { key: "s", label: "Seuil", align: "right" }, { key: "st", label: "Situation", render: (x) => <Badge tone={x.st === "Épidémie" || x.st === "Alerte" ? "danger" : x.st === "Surveillance" ? "warn" : "ok"}>{x.st}</Badge> }, { key: "a", label: "", render: (x) => x.st === "Épidémie" || x.st === "Alerte" ? <Btn sm v="soft" onClick={() => toast(`Équipe de riposte de ${x.d} mobilisée ; message envoyé aux structures du district`)}>Déclencher la riposte</Btn> : null }]} /></Panel>
      <Panel title="Courbe épidémique — rougeole, Kolda"><Bars values={[0, 1, 0, 2, 1, 3, 5, 8, 14]} labels={["S38", "S39", "S40", "S41", "S42", "S43", "S44", "S45", "S46"]} highlightLast /><p className="mt-2 text-xs text-muted">Seuil épidémique (5 cas) dépassé depuis la semaine 45.</p></Panel>
    </div>
  );
}
export function Capacites() {
  const caps = REGIONS.map((r, i) => ({ id: r, r, lits: [412, 96, 74, 58, 81, 44, 52, 70, 39, 61, 22, 35, 31, 48][i], rea: [14, 2, 1, 0, 3, 0, 1, 2, 0, 1, 0, 0, 1, 1][i], o2: [88, 61, 45, 72, 58, 33, 66, 70, 52, 41, 28, 49, 55, 63][i] }));
  return <Panel pad={false} title="Capacités disponibles maintenant" sub="Mises à jour en temps réel par chaque hôpital connecté"><Table rows={caps} pageSize={14} cols={[{ key: "r", label: "Région", render: (x) => <b>{x.r}</b> }, { key: "lits", label: "Lits libres", align: "right" }, { key: "rea", label: "Lits de réanimation libres", render: (x) => <span className={cx(x.rea === 0 && "font-bold text-danger")}>{x.rea}</span>, align: "right" }, { key: "o2", label: "Réserve d'oxygène", render: (x) => <div className="w-32"><div className="text-xs">{x.o2} %</div><Progress value={x.o2} tone={x.o2 < 35 ? "danger" : x.o2 < 50 ? "warn" : "ok"} /></div> }]} /></Panel>;
}
export function RupturesNat() {
  const rows = [["Artéméther-luméfantrine (ACT)", 7, "Kédougou, Kolda, Sédhiou…", "Livraison PNA en cours"], ["Ocytocine", 3, "Matam, Kaffrine, Louga", "Redéploiement entre régions proposé"], ["Insuline", 4, "Ziguinchor, Fatick…", "Commande urgente"], ["Tests de dépistage rapide du VIH", 2, "Tambacounda, Kédougou", "Stock national suffisant"], ["Sulfate de magnésium", 1, "Matam", "Redéploiement depuis Saint-Louis"]].map((r, i) => ({ id: String(i), m: r[0] as string, n: r[1] as number, w: r[2] as string, a: r[3] as string }));
  return <div className="grid gap-6 xl:grid-cols-2"><Panel pad={false} title="Médicaments traceurs en rupture"><Table rows={rows} cols={[{ key: "m", label: "Produit", render: (x) => <b>{x.m}</b> }, { key: "n", label: "Structures en rupture", align: "right" }, { key: "w", label: "Où" }, { key: "a", label: "Action" }]} /></Panel><Panel title="Disponibilité des médicaments traceurs (%)"><Bars values={[82, 84, 83, 86, 85, 88, 87, 89, 90, 88, 91, 92]} labels={MONTHS} highlightLast /></Panel></div>;
}

/* ================================================================ Sécurité : sessions, continuité, droits des patients */
export function Sessions() {
  const { toast } = useDemo();
  const [s, setS] = useState([["Dr Cheikh Fall", "Médecin", "Poste MED-12", "Dakar — hôpital", "il y a 2 min"], ["Khady Diouf", "Infirmière", "Tablette IDE-07", "Dakar — hôpital", "il y a 1 min"], ["Fatou Ba", "Caissière", "Caisse 1", "Dakar — hôpital", "il y a 4 min"], ["Dr Awa Seck", "Biologiste", "Téléphone (application)", "Hors de l'hôpital", "il y a 31 min"], ["compte f.diallo", "Infirmier", "Navigateur inconnu", "Adresse étrangère", "il y a 3 h"]].map((r, i) => ({ id: String(i), u: r[0], r: r[1], d: r[2], l: r[3], t: r[4] })));
  return <Panel pad={false} title="Sessions ouvertes"><Table rows={s} cols={[{ key: "u", label: "Utilisateur", render: (x) => <b>{x.u}</b> }, { key: "r", label: "Rôle" }, { key: "d", label: "Appareil" }, { key: "l", label: "Lieu", render: (x) => x.l === "Adresse étrangère" ? <Badge tone="danger">{x.l}</Badge> : x.l }, { key: "t", label: "Dernière activité" }, { key: "a", label: "", render: (x) => <Btn sm v={x.l === "Adresse étrangère" ? "danger" : "ghost"} onClick={() => { setS(s.filter((y) => y.id !== x.id)); toast(x.l === "Adresse étrangère" ? "Session coupée, compte bloqué, mot de passe à réinitialiser, responsable sécurité prévenu" : "Session fermée"); }}>{x.l === "Adresse étrangère" ? "Bloquer" : "Fermer"}</Btn> }]} /></Panel>;
}
export function Continuite() {
  const { toast } = useDemo();
  const [test, setTest] = useState(false);
  return <div className="grid gap-6 xl:grid-cols-2"><Panel title="Sauvegardes et reprise"><KV items={[["Dernière sauvegarde complète", "aujourd'hui 03:00 — vérifiée"], ["Copie sur le second site", "réplication continue (moins de 5 min de retard)"], ["Durée de reprise visée", "moins de 4 heures"], ["Perte de données maximale", "moins de 15 minutes"], ["Dernier exercice de reprise", test ? "aujourd'hui — réussi en 2 h 10" : "12/09/2026 — réussi en 2 h 40"]]} /><Btn className="mt-4" onClick={() => { setTest(true); toast("Exercice de reprise simulé : système rétabli sur le second site en 2 h 10"); }}>Lancer un exercice de reprise</Btn></Panel><Panel title="Fonctionnement en mode dégradé"><ul className="flex flex-col gap-2 text-sm">{["Coupure d'Internet : l'hôpital continue, synchronisation au retour", "Coupure d'électricité : serveurs sur onduleur et groupe", "Panne du serveur : bascule automatique sur le second site", "Panne générale : formulaires papier de secours imprimables"].map((x) => <li key={x} className="rounded-xl bg-bg px-3 py-2">✓ {x}</li>)}</ul></Panel></div>;
}
export function DroitsPatients() {
  const { toast } = useDemo();
  const [req, setReq] = useState([["Demande d'accès à son dossier", "Mamadou NDIAYE", "12/11", "En cours"], ["Opposition au partage avec les autres hôpitaux", "Aïssatou BA", "10/11", "Terminé"], ["Rectification d'une adresse", "Cheikh DIALLO", "08/11", "Terminé"]].map((r, i) => ({ id: String(i), t: r[0], p: r[1], d: r[2], st: r[3] })));
  return <div className="grid gap-6 xl:grid-cols-[1fr_340px]"><Panel pad={false} title="Demandes des patients (protection des données)"><Table rows={req} cols={[{ key: "t", label: "Demande", render: (x) => <b>{x.t}</b> }, { key: "p", label: "Patient" }, { key: "d", label: "Reçue le" }, { key: "st", label: "Statut", render: (x) => <Status s={x.st} /> }, { key: "a", label: "", render: (x) => x.st === "En cours" ? <Btn sm onClick={() => { setReq(req.map((y) => (y.id === x.id ? { ...y, st: "Terminé" } : y))); toast("Copie du dossier remise au patient (portail et papier), demande clôturée dans les délais"); }}>Traiter</Btn> : null }]} /></Panel><Panel title="Consentements"><KV items={[["Patients acceptant le partage du dossier", "97,8 %"], ["Oppositions enregistrées", "412"], ["Délai moyen de réponse aux demandes", "6 jours"]]} /></Panel></div>;
}

/* ================================================================ Tableau de bord : activité, comparaison, objectifs */
export function DbActivite() {
  const rows = SERVICES.map((s, i) => ({ id: s.id, n: s.name, c: [1240, 0, 812, 1105, 1240, 410, 0, 0, 120, 290][i] || 0, a: [210, 980, 64, 340, 260, 190, 48, 72, 0, 35][i] || 0, dms: [5.2, 0.3, 6.1, 2.4, 4.0, 3.8, 6.2, 9.4, 0, 4.4][i], occ: [94, 88, 76, 82, 91, 79, 88, 71, 0, 83][i] })).filter((x) => x.occ);
  return <Panel pad={false} title="Activité par service (mois en cours)"><Table rows={rows} cols={[{ key: "n", label: "Service", render: (x) => <b>{x.n}</b> }, { key: "c", label: "Consultations", align: "right" }, { key: "a", label: "Admissions", align: "right" }, { key: "dms", label: "Durée moyenne de séjour", render: (x) => `${String(x.dms).replace(".", ",")} j`, align: "right" }, { key: "occ", label: "Occupation", render: (x) => <div className="w-32"><div className="text-xs">{x.occ} %</div><Progress value={x.occ} tone={x.occ > 92 ? "danger" : x.occ > 85 ? "warn" : "ok"} /></div> }]} /></Panel>;
}
export function DbComparaison() {
  const ind = [["Durée moyenne de séjour (jours)", 4.9, 6.1, true], ["Délai de rendu des résultats (heures)", 2.2, 5.0, true], ["Taux d'encaissement (%)", 87, 64, false], ["Satisfaction des patients (%)", 78, 66, false], ["Infections associées aux soins (%)", 3.1, 5.8, true], ["Dossiers complets à la sortie (%)", 88, 52, false]] as const;
  return <Panel title="Notre hôpital comparé à la médiane des hôpitaux connectés"><ul className="flex flex-col gap-4">{ind.map(([l, us, med, lower]) => { const better = lower ? us < med : us > med; return <li key={l}><div className="flex justify-between text-sm"><b>{l}</b><span className={better ? "text-ok" : "text-warn"}>{String(us).replace(".", ",")} · médiane {String(med).replace(".", ",")} {better ? "✓" : ""}</span></div><div className="mt-1 grid grid-cols-2 gap-1"><Progress value={(us / Math.max(us, med)) * 100} tone={better ? "ok" : "warn"} /><Progress value={(med / Math.max(us, med)) * 100} tone="primary" /></div></li>; })}</ul><p className="mt-3 text-xs text-muted">Barre de gauche : notre hôpital · barre de droite : médiane nationale.</p></Panel>;
}
export function DbObjectifs() {
  const obj = [["Taux d'occupation des lits", "85 %", 88, "réalisé 88 %"], ["Consultations prénatales CPN4", "80 %", 71, "réalisé 71 %"], ["Recouvrement auprès des organismes en moins de 60 jours", "75 %", 68, "réalisé 68 %"], ["Dossiers patients 100 % électroniques", "100 %", 100, "atteint"], ["Délai d'attente à l'accueil < 20 min", "100 %", 86, "86 % des jours"]] as const;
  return <Panel title="Contrat de performance avec le Ministère — objectifs 2026"><ul className="flex flex-col gap-4">{obj.map(([l, c, v, t]) => <li key={l}><div className="flex justify-between text-sm"><b>{l}</b><span>objectif {c} · {t}</span></div><Progress value={v} tone={v >= 85 ? "ok" : "warn"} /></li>)}</ul></Panel>;
}
export const _d7 = [HBars, Input, Field, Kpi];
