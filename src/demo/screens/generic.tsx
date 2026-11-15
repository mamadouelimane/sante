"use client";
import { useState, type ReactNode } from "react";
import { MONTHS, SERIES } from "../data";
import { ModuleHead } from "../shell";
import { useDemo } from "../store";
import { Badge, Bars, Btn, Drawer, Field, HBars, Input, KV, Kpi, Lines, Panel, Select, Status, Table } from "../ui";

type Row = Record<string, string> & { id: string };
export type GenConfig = {
  kpis: [string, string, string?, ("ok" | "warn" | "danger" | "neutral")?][];
  chart?: { title: string; kind: "bars" | "lines" | "hbars"; values?: number[]; labels?: string[]; series?: { name: string; values: number[] }[]; items?: [string, number][]; unit?: string; ref?: { value: number; label: string } };
  table: { title: string; cols: [string, string][]; rows: string[][]; status?: string; flow?: string[]; search?: boolean; filter?: string };
  form?: { title: string; fields: [string, string, string[]?][]; toast: string; initialStatus?: string };
  side?: { title: string; items: string[]; tone?: "info" | "warn" | "ok" | "danger" };
  extra?: ReactNode;
};

export function Generic({ id, cfg }: { id: string; cfg: GenConfig }) {
  const { toast } = useDemo();
  const [rows, setRows] = useState<Row[]>(() => cfg.table.rows.map((r, i) => ({ id: String(i), ...Object.fromEntries(cfg.table.cols.map(([k], j) => [k, r[j] ?? ""])) }) as Row));
  const [sel, setSel] = useState<Row | null>(null);
  const [open, setOpen] = useState(false);
  const [f, setF] = useState<Record<string, string>>({});
  const st = cfg.table.status;
  const flow = cfg.table.flow;
  const nextOf = (s: string) => (flow ? flow[flow.indexOf(s) + 1] : undefined);
  const cur = sel ? rows.find((r) => r.id === sel.id) : undefined;
  const filterKey = cfg.table.filter;
  const opts = filterKey ? Array.from(new Set(rows.map((r) => r[filterKey]))) : [];
  return (
    <>
      <ModuleHead id={id} actions={cfg.form && <Btn onClick={() => { setF({}); setOpen(true); }}>+ {cfg.form.title}</Btn>} />
      <div className={`mb-6 grid grid-cols-2 gap-4 ${cfg.kpis.length >= 4 ? "lg:grid-cols-4" : "lg:grid-cols-3"}`}>
        {cfg.kpis.map(([l, v, h, t]) => <Kpi key={l} label={l} value={v} hint={h} tone={t} />)}
      </div>
      <div className={cfg.side || cfg.chart ? "grid gap-6 xl:grid-cols-[1fr_380px]" : ""}>
        <Panel title={cfg.table.title} pad={false}>
          <Table rows={rows} onRow={setSel} pageSize={10}
            search={cfg.table.search === false ? undefined : (r) => Object.values(r).join(" ")}
            filters={filterKey ? [{ label: cfg.table.cols.find(([k]) => k === filterKey)?.[1] ?? "", options: opts, get: (r) => r[filterKey] }] : undefined}
            cols={cfg.table.cols.map(([k, l]) => ({ key: k, label: l, render: k === st ? (r: Row) => <Status s={r[k]} /> : k === cfg.table.cols[0][0] ? (r: Row) => <b>{r[k]}</b> : undefined }))} />
        </Panel>
        {(cfg.chart || cfg.side) && (
          <div className="flex flex-col gap-6">
            {cfg.chart && <Panel title={cfg.chart.title}>
              {cfg.chart.kind === "bars" && <Bars values={cfg.chart.values!} labels={cfg.chart.labels ?? MONTHS} unit={cfg.chart.unit} highlightLast height={170} />}
              {cfg.chart.kind === "lines" && <Lines series={cfg.chart.series!} labels={cfg.chart.labels ?? MONTHS} refLine={cfg.chart.ref} height={170} />}
              {cfg.chart.kind === "hbars" && <HBars items={cfg.chart.items!.map(([label, value]) => ({ label, value }))} unit={cfg.chart.unit} />}
            </Panel>}
            {cfg.side && <Panel title={cfg.side.title}><ul className="flex flex-col gap-2 text-sm">{cfg.side.items.map((x) => <li key={x} className={`rounded-xl px-3 py-2 ${cfg.side!.tone === "danger" ? "bg-danger-soft text-danger" : cfg.side!.tone === "warn" ? "bg-warn-soft text-warn" : cfg.side!.tone === "ok" ? "bg-ok-soft text-ok" : "bg-info-soft text-info"}`}>{x}</li>)}</ul></Panel>}
          </div>
        )}
      </div>
      {cfg.extra && <div className="mt-6">{cfg.extra}</div>}
      <Drawer open={!!cur} onClose={() => setSel(null)} title={cur ? cur[cfg.table.cols[0][0]] : ""} footer={cur && st && nextOf(cur[st]) ? <Btn onClick={() => { const n = nextOf(cur[st])!; setRows(rows.map((r) => (r.id === cur.id ? { ...r, [st]: n } : r))); toast(`Statut mis à jour : ${n}`); }}>Passer à « {nextOf(cur[st])} »</Btn> : undefined}>
        {cur && <>
          <KV items={cfg.table.cols.map(([k, l]) => [l, k === st ? <Status s={cur[k]} /> : cur[k]])} />
          {flow && st && <div className="mt-6"><div className="mb-2 text-xs font-semibold uppercase text-muted">Circuit</div><div className="flex flex-wrap items-center gap-1 text-xs">{flow.map((s, i) => <span key={s} className="flex items-center gap-1"><span className={`rounded-full px-2.5 py-1 font-semibold ${flow.indexOf(cur[st]) >= i ? "bg-primary text-white" : "bg-bg text-muted"}`}>{s}</span>{i < flow.length - 1 && <span className="text-muted">→</span>}</span>)}</div></div>}
          <div className="mt-6 rounded-xl bg-bg p-3 text-xs text-muted">Toute action est horodatée et attribuée à son auteur.</div>
        </>}
      </Drawer>
      {cfg.form && <Drawer open={open} onClose={() => setOpen(false)} title={cfg.form.title} footer={<><Btn v="secondary" onClick={() => setOpen(false)}>Annuler</Btn><Btn onClick={() => { const r = { id: String(Date.now()), ...Object.fromEntries(cfg.table.cols.map(([k]) => [k, f[k] ?? ""])) } as Row; if (st && cfg.form!.initialStatus) r[st] = cfg.form!.initialStatus; setRows([r, ...rows]); setOpen(false); toast(cfg.form!.toast); }}>Enregistrer</Btn></>}>
        <div className="grid gap-4">{cfg.form.fields.map(([k, l, o]) => <Field key={k} label={l}>{o ? <Select value={f[k] ?? ""} onChange={(e) => setF({ ...f, [k]: e.target.value })}><option value="">Choisir…</option>{o.map((x) => <option key={x}>{x}</option>)}</Select> : <Input value={f[k] ?? ""} onChange={(e) => setF({ ...f, [k]: e.target.value })} />}</Field>)}</div>
      </Drawer>}
    </>
  );
}

const sv = (k: keyof typeof SERIES, m = 1) => SERIES[k].map((v) => Math.round(v * m * 10) / 10);

export const GEN: Record<string, GenConfig> = {
  /* ------------------------------------------------ Soins */
  reanimation: {
    kpis: [["Lits de réanimation occupés", "7 / 8", "88 %", "warn"], ["Patients ventilés", "4"], ["Durée moyenne de séjour", "6,2 j"], ["Mortalité standardisée (IGS II)", "0,92", "attendu 1,00", "ok"]],
    chart: { title: "Lit R3 — pression artérielle moyenne (mmHg), 12 dernières heures", kind: "lines", labels: ["0h", "1h", "2h", "3h", "4h", "5h", "6h", "7h", "8h", "9h", "10h", "11h"], series: [{ name: "PAM", values: [58, 61, 63, 66, 64, 68, 71, 70, 73, 72, 74, 75] }, { name: "Fréquence cardiaque /2", values: [62, 60, 58, 56, 55, 54, 52, 51, 50, 50, 49, 48] }], ref: { value: 65, label: "objectif PAM 65" } },
    table: { title: "Patients en réanimation", cols: [["lit", "Lit"], ["patient", "Patient"], ["diag", "Diagnostic"], ["support", "Suppléances"], ["score", "SOFA"], ["j", "Jour"], ["statut", "Statut"]], status: "statut", rows: [["R1", "Moussa SOW, 54 ans", "Choc septique, pneumopathie", "Ventilation, noradrénaline", "11", "J3", "Instable"], ["R2", "Awa FALL, 31 ans", "Éclampsie, post-césarienne", "Ventilation", "7", "J1", "Instable"], ["R3", "Ibrahima KANE, 67 ans", "AVC hémorragique", "Ventilation", "9", "J5", "Stable"], ["R4", "Fatou NDIAYE, 9 ans", "Paludisme grave, coma", "Oxygène", "6", "J2", "Amélioration"], ["R5", "Omar DIENG, 45 ans", "Polytraumatisme (accident de la route)", "Ventilation, transfusion", "10", "J4", "Stable"], ["R6", "Seynabou BA, 72 ans", "Insuffisance rénale aiguë", "Dialyse", "8", "J6", "Amélioration"], ["R7", "Pape THIAM, 38 ans", "Intoxication", "Surveillance", "3", "J1", "Sortie prévue"], ["R8", "—", "", "", "", "", "Libre"]] },
    side: { title: "Alertes de surveillance", tone: "danger", items: ["R1 : lactates 4,2 mmol/l, en hausse", "R2 : TA 165/110, sulfate de magnésium en cours", "R5 : hémoglobine 7,1 g/dl, transfusion demandée"] },
  },
  specialites: {
    kpis: [["Spécialités couvertes", "24"], ["Consultations spécialisées / mois", "6 240"], ["Délai moyen d'un rendez-vous", "9 jours", "−12 jours", "ok"], ["Formulaires de spécialité", "38"]],
    chart: { title: "Consultations par spécialité (ce mois)", kind: "hbars", items: [["Cardiologie", 812], ["Pédiatrie", 1240], ["Gynécologie", 1105], ["Ophtalmologie", 684], ["ORL", 402], ["Dermatologie", 377], ["Néphrologie et dialyse", 290], ["Psychiatrie", 233], ["Odontologie", 512]] },
    table: { title: "Formulaires de spécialité disponibles", filter: "spec", cols: [["form", "Formulaire"], ["spec", "Spécialité"], ["contenu", "Contenu"], ["usage", "Utilisations / mois"]], rows: [["Bilan cardiologique et ECG", "Cardiologie", "Facteurs de risque, ECG, échographie cardiaque, score de risque", "640"], ["Séance d'hémodialyse", "Néphrologie et dialyse", "Poids sec, accès vasculaire, paramètres de la séance", "1 150"], ["Examen ophtalmologique", "Ophtalmologie", "Acuité visuelle, tension oculaire, fond d'œil", "684"], ["Schéma dentaire", "Odontologie", "Odontogramme interactif, actes par dent", "512"], ["Courbe de croissance", "Pédiatrie", "Poids, taille, périmètre crânien, courbes OMS", "1 240"], ["Consultation prénatale", "Gynécologie", "Âge gestationnel, hauteur utérine, BCF, CPN1 à CPN8", "980"], ["Évaluation psychiatrique", "Psychiatrie", "Échelles validées, risque suicidaire, plan de soins", "233"], ["Audiogramme", "ORL", "Seuils auditifs par fréquence", "160"], ["Suivi de la drépanocytose", "Hématologie", "Crises, transfusions, hydroxyurée, dépistage", "210"], ["Bilan oncologique", "Oncologie", "Stade TNM, protocole de chimiothérapie, RCP", "145"]] },
    form: { title: "Nouveau formulaire", fields: [["form", "Nom du formulaire"], ["spec", "Spécialité", ["Cardiologie", "Pédiatrie", "Gynécologie", "Ophtalmologie", "Hématologie", "Oncologie"]], ["contenu", "Contenu"]], toast: "Formulaire créé sans développement : disponible immédiatement dans les dossiers" },
  },
  programmes: {
    kpis: [["Patients suivis en programmes", "8 412"], ["Perdus de vue (VIH)", "4,1 %", "objectif < 5 %", "ok"], ["Succès thérapeutique TB", "89 %", "objectif 90 %", "warn"], ["Couverture Penta 3", "94 %", "", "ok"]],
    chart: { title: "Cas de paludisme confirmés par mois", kind: "bars", values: sv("paludisme") },
    table: { title: "Cohortes des programmes nationaux", filter: "prog", cols: [["prog", "Programme"], ["cohorte", "Cohorte"], ["patients", "Patients"], ["ind", "Indicateur clé"], ["valeur", "Valeur"], ["statut", "État"]], status: "statut", rows: [["PNLP — Paludisme", "Cas confirmés 2026", "612 ce mois", "Taux de confirmation par TDR", "98 %", "Conforme"], ["PNT — Tuberculose", "Cohorte T2 2026", "143", "Succès thérapeutique", "89 %", "À surveiller"], ["CNLS — VIH", "File active", "1 208", "Charge virale indétectable", "86 %", "Conforme"], ["PEV — Vaccination", "Enfants de 0 à 11 mois", "2 214", "Penta 3", "94 %", "Conforme"], ["SMNI — Santé de la mère", "Grossesses suivies", "1 760", "CPN4 et plus", "71 %", "À surveiller"], ["Maladies non transmissibles", "Hypertension et diabète", "2 950", "Tension contrôlée", "58 %", "À surveiller"], ["Nutrition", "Malnutrition aiguë sévère", "137", "Guérison", "84 %", "Conforme"]] },
    side: { title: "Relances automatiques", items: ["43 patients VIH en retard de plus de 7 jours : SMS envoyés", "12 enfants en retard de vaccin : agents communautaires prévenus", "6 patients TB n'ont pas pris leur traitement cette semaine"] },
  },
  nutrition: {
    kpis: [["Repas servis aujourd'hui", "1 386"], ["Régimes spéciaux", "214", "15 % des patients"], ["Enfants en malnutrition suivis", "137"], ["Dépistage à l'admission", "92 %", "", "ok"]],
    table: { title: "Suivi nutritionnel", filter: "prise", cols: [["patient", "Patient"], ["service", "Service"], ["mesure", "Mesure"], ["etat", "État"], ["prise", "Prise en charge"], ["statut", "Statut"]], status: "statut", rows: [["Mamadou SY, 2 ans", "Pédiatrie", "PB 108 mm, P/T < −3 Z", "Malnutrition aiguë sévère", "F-75 puis F-100", "En cours"], ["Ndèye FAYE, 18 mois", "Pédiatrie", "PB 121 mm", "Malnutrition modérée", "Aliment thérapeutique prêt à l'emploi", "En cours"], ["Alioune DIOP, 65 ans", "Médecine", "IMC 16,8", "Dénutrition", "Compléments oraux", "En cours"], ["Coumba SARR, 54 ans", "Endocrinologie", "Glycémie 2,9 g/l", "Diabète déséquilibré", "Régime diabétique", "Amélioration"], ["Babacar NIANG, 47 ans", "Néphrologie", "Kaliémie 5,6", "Insuffisance rénale", "Régime pauvre en potassium", "Stable"], ["Aïssatou BA, 3 ans", "Pédiatrie", "PB 128 mm", "Guérie", "Sortie du programme", "Terminé"]] },
    chart: { title: "Régimes prescrits (nombre de patients)", kind: "hbars", items: [["Normal", 1172], ["Diabétique", 86], ["Sans sel", 64], ["Mixé / semi-liquide", 31], ["Hyperprotéiné", 21], ["Renal", 12]] },
  },
  "aide-decision": {
    kpis: [["Protocoles nationaux intégrés", "46"], ["Alertes affichées ce mois", "1 932"], ["Alertes suivies d'effet", "71 %", "", "ok"], ["Calculs de score automatiques", "12"]],
    table: { title: "Bibliothèque de protocoles", filter: "source", cols: [["proto", "Protocole"], ["source", "Source"], ["declencheur", "Se déclenche quand…"], ["version", "Version"]], rows: [["Prise en charge du paludisme simple et grave", "PNLP Sénégal", "Fièvre + TDR positif, ou signes de gravité", "2025"], ["Prise en charge intégrée des maladies de l'enfant (PCIME)", "MSAS / OMS", "Enfant de moins de 5 ans en consultation", "2024"], ["Pré-éclampsie et éclampsie", "SMNI", "TA ≥ 140/90 après 20 semaines", "2024"], ["Sepsis de l'adulte", "Société de réanimation", "Score qSOFA ≥ 2", "2025"], ["Crise drépanocytaire", "Centre national de la drépanocytose", "Patient drépanocytaire + douleur ou fièvre", "2023"], ["Hypertension artérielle", "MSAS", "TA ≥ 140/90 à deux reprises", "2024"], ["Antibioprophylaxie chirurgicale", "CLIN", "Programmation d'une intervention", "2025"], ["Ajustement des doses en insuffisance rénale", "Pharmacie", "Clairance < 60 ml/min", "2025"]] },
    extra: <Panel title="Exemple : le protocole se déclenche dans la consultation"><div className="grid gap-4 md:grid-cols-3"><div className="rounded-xl bg-bg p-4 text-sm"><b>1. Le médecin saisit</b><br />Température 38,9 °C chez Aminata DIOP, drépanocytaire.</div><div className="rounded-xl bg-info-soft p-4 text-sm text-info"><b>2. Le système propose</b><br />TDR paludisme, NFS, radiographie thoracique ; hydratation ; antalgiques de palier adapté ; pas d&apos;AINS si atteinte rénale.</div><div className="rounded-xl bg-ok-soft p-4 text-sm text-ok"><b>3. Le médecin décide</b><br />Il accepte ou ignore chaque suggestion. Le choix est tracé, le médecin reste maître de sa décision.</div></div></Panel>,
  },
  deces: {
    kpis: [["Décès ce mois", "38"], ["Certificats électroniques", "100 %", "", "ok"], ["Causes codées CIM-11", "97 %", "", "ok"], ["Décès maternels audités", "1 / 1", "revue sous 7 jours", "ok"]],
    table: { title: "Registre des décès", cols: [["num", "N°"], ["patient", "Défunt"], ["service", "Service"], ["cause", "Cause initiale (CIM-11)"], ["date", "Date"], ["statut", "Statut"]], status: "statut", flow: ["Constaté", "Certificat signé", "Déclaré à l'état civil", "Corps remis"], rows: [["DC-0412", "Homme, 71 ans", "Médecine", "BA41 Infarctus du myocarde", "14/11", "Déclaré à l'état civil"], ["DC-0411", "Femme, 29 ans", "Maternité", "JA24 Hémorragie du post-partum", "13/11", "Corps remis"], ["DC-0410", "Garçon, 2 ans", "Pédiatrie", "1F45 Paludisme grave", "12/11", "Corps remis"], ["DC-0413", "Homme, 58 ans", "Réanimation", "1G41 Sepsis", "15/11", "Constaté"], ["DC-0409", "Femme, 83 ans", "Médecine", "8B20 AVC", "11/11", "Corps remis"]] },
    side: { title: "Morgue", items: ["Capacité : 12 cases · 5 occupées", "Durée moyenne de séjour : 1,8 jour", "Remise des corps tracée avec pièce d'identité du proche"] },
  },
  /* ------------------------------------------------ Médico-technique */
  "banque-sang": {
    kpis: [["Poches disponibles", "214"], ["O négatif", "6", "stock critique", "danger"], ["Transfusions ce mois", "389"], ["Incidents transfusionnels", "0", "déclarés à l'hémovigilance", "ok"]],
    chart: { title: "Stock par groupe sanguin (poches)", kind: "hbars", items: [["O+", 72], ["A+", 48], ["B+", 41], ["AB+", 12], ["O−", 6], ["A−", 9], ["B−", 7], ["AB−", 3]] },
    table: { title: "Demandes de produits sanguins", cols: [["num", "N°"], ["patient", "Patient"], ["groupe", "Groupe"], ["produit", "Produit"], ["urgence", "Urgence"], ["statut", "Statut"]], status: "statut", flow: ["Demandée", "Compatibilité faite", "Délivrée", "Transfusée"], rows: [["TS-881", "Awa FALL (réanimation)", "O+", "2 concentrés de globules rouges", "Vitale", "Délivrée"], ["TS-882", "Omar DIENG (réanimation)", "A+", "2 CGR + 2 plasmas", "Urgente", "Compatibilité faite"], ["TS-883", "Aminata DIOP (médecine)", "O+", "1 concentré de globules rouges", "Programmée", "Demandée"], ["TS-879", "Fatou NDIAYE (pédiatrie)", "B+", "1 CGR pédiatrique", "Urgente", "Transfusée"]] },
    side: { title: "Traçabilité « de la veine à la veine »", tone: "ok", items: ["Chaque poche est suivie du donneur au receveur", "Contrôle ultime au lit par code-barres", "Lien avec le Centre national de transfusion sanguine"] },
  },
  anapath: {
    kpis: [["Prélèvements en cours", "86"], ["Délai moyen de diagnostic", "9 jours", "−6 jours", "ok"], ["Cancers diagnostiqués ce mois", "41"], ["Cas présentés en RCP", "28"]],
    table: { title: "Prélèvements d'anatomie pathologique", filter: "type", cols: [["num", "N°"], ["patient", "Patient"], ["type", "Type"], ["organe", "Organe"], ["service", "Demandeur"], ["statut", "Statut"]], status: "statut", flow: ["Reçu", "Macroscopie", "Coupes et colorations", "Lecture", "Compte rendu signé"], rows: [["AP-2611", "Femme, 46 ans", "Biopsie", "Sein", "Gynécologie", "Lecture"], ["AP-2610", "Femme, 38 ans", "Frottis cervical", "Col de l'utérus", "Gynécologie", "Compte rendu signé"], ["AP-2609", "Homme, 63 ans", "Biopsie", "Prostate", "Urologie", "Coupes et colorations"], ["AP-2608", "Homme, 55 ans", "Pièce opératoire", "Estomac", "Chirurgie", "Macroscopie"], ["AP-2607", "Femme, 51 ans", "Cytoponction", "Thyroïde", "ORL", "Reçu"]] },
    side: { title: "Registre des cancers", items: ["Chaque diagnostic alimente le registre national des cancers", "Codage CIM-O-3 (topographie et morphologie)"] },
  },
  sterilisation: {
    kpis: [["Boîtes stérilisées aujourd'hui", "146"], ["Cycles d'autoclave", "11", "tous conformes", "ok"], ["Boîtes en circulation", "412"], ["Non-conformités ce mois", "2", "", "warn"]],
    table: { title: "Suivi des boîtes d'instruments", filter: "statut", cols: [["boite", "Boîte"], ["contenu", "Contenu"], ["cycle", "Cycle"], ["destination", "Destination"], ["peremption", "Péremption"], ["statut", "Statut"]], status: "statut", flow: ["Lavage", "Conditionnement", "Stérilisation", "Stockée", "Utilisée"], rows: [["BX-CES-04", "Césarienne (52 instruments)", "Autoclave 2 — cycle 1108", "Bloc 3", "15/12", "Stockée"], ["BX-LAP-02", "Laparotomie (68 instruments)", "Autoclave 1 — cycle 2241", "Bloc 1", "14/12", "Utilisée"], ["BX-PET-11", "Petite chirurgie (18 instruments)", "—", "Urgences", "—", "Lavage"], ["BX-ORT-01", "Orthopédie (91 instruments)", "Autoclave 2 — cycle 1109", "Bloc 2", "15/12", "Stérilisation"], ["BX-ACC-07", "Accouchement (14 instruments)", "—", "Maternité", "—", "Conditionnement"]] },
    side: { title: "Lien patient", tone: "ok", items: ["Chaque boîte utilisée est rattachée au dossier du patient opéré", "En cas d'alerte, on retrouve tous les patients concernés"] },
  },
  /* ------------------------------------------------ Finances */
  comptabilite: {
    kpis: [["Recettes cumulées 2026", "4,21 Md FCFA"], ["Taux d'exécution budgétaire", "78 %", "au 15 novembre"], ["Créances sur les organismes", "612 M FCFA", "", "warn"], ["Délai de paiement fournisseurs", "54 jours", "−22 jours", "ok"]],
    chart: { title: "Recettes mensuelles (M FCFA)", kind: "bars", values: sv("recettes") },
    table: { title: "Exécution du budget par titre", cols: [["titre", "Titre budgétaire"], ["prevu", "Prévu (M FCFA)"], ["engage", "Engagé"], ["liquide", "Liquidé"], ["taux", "Taux"]], search: false, rows: [["Titre 1 — Charges de personnel", "2 140", "1 712", "1 690", "80 %"], ["Titre 2 — Médicaments et consommables", "1 320", "1 118", "1 002", "85 %"], ["Titre 3 — Hôtellerie et fonctionnement", "640", "471", "430", "74 %"], ["Titre 4 — Investissements et amortissements", "980", "512", "398", "52 %"], ["Recettes — prestations aux patients", "2 600", "—", "2 154", "83 %"], ["Recettes — subventions de l'État", "2 400", "—", "1 780", "74 %"]] },
    side: { title: "Conformité", tone: "ok", items: ["Plan comptable des établissements publics de santé", "Écritures générées automatiquement depuis la facturation et la caisse", "États financiers prêts pour l'agent comptable et la Cour des comptes"] },
  },
  couts: {
    kpis: [["Coût moyen d'une journée d'hospitalisation", "48 600 FCFA"], ["Coût moyen d'une consultation", "7 900 FCFA"], ["Coût d'un accouchement", "61 000 FCFA"], ["Coût d'une césarienne", "212 000 FCFA", "tarif forfaitaire : 85 000", "warn"]],
    chart: { title: "Résultat par service (M FCFA, ce trimestre)", kind: "hbars", items: [["Imagerie", 64], ["Laboratoire", 51], ["Chirurgie", 22], ["Médecine interne", 8], ["Pédiatrie", -14], ["Maternité", -31], ["Urgences", -46]] },
    table: { title: "Coûts complets par activité", cols: [["activite", "Activité"], ["direct", "Coûts directs"], ["indirect", "Coûts indirects"], ["total", "Coût complet"], ["tarif", "Tarif actuel"], ["ecart", "Écart"]], search: false, rows: [["Consultation de médecine", "5 200", "2 700", "7 900", "5 000", "−2 900"], ["Journée en médecine", "31 400", "17 200", "48 600", "15 000", "−33 600"], ["Accouchement normal", "38 000", "23 000", "61 000", "25 000", "−36 000"], ["Césarienne", "139 000", "73 000", "212 000", "85 000", "−127 000"], ["Séance d'hémodialyse", "52 000", "18 000", "70 000", "Gratuite", "−70 000"], ["Scanner cérébral", "24 000", "11 000", "35 000", "60 000", "+25 000"]] },
    side: { title: "À quoi ça sert", items: ["Négocier les tarifs avec la SEN-CSU sur des chiffres réels", "Calculer le vrai coût des politiques de gratuité", "Préparer le financement à la performance"] },
  },
  /* ------------------------------------------------ Logistique */
  achats: {
    kpis: [["Commandes en cours", "37"], ["Montant engagé ce mois", "184 M FCFA"], ["Délai moyen de livraison", "12 jours"], ["Marchés conformes au code", "100 %", "", "ok"]],
    table: { title: "Bons de commande", filter: "fournisseur", cols: [["num", "N°"], ["objet", "Objet"], ["fournisseur", "Fournisseur"], ["montant", "Montant (FCFA)"], ["procedure", "Procédure"], ["statut", "Statut"]], status: "statut", flow: ["Demande", "Validé", "Commandé", "Livré", "Payé"], rows: [["BC-1182", "Médicaments essentiels (lot de novembre)", "SEN-PNA", "42 000 000", "Achat public", "Livré"], ["BC-1183", "Réactifs de biochimie", "Laborex Sénégal", "11 400 000", "Demande de cotation", "Commandé"], ["BC-1184", "Gants et seringues", "Medisen", "6 800 000", "Demande de cotation", "Validé"], ["BC-1185", "Pièces pour le scanner", "Siemens Healthineers", "18 500 000", "Entente directe", "Demande"], ["BC-1179", "Linge hospitalier", "Textile Sahel", "4 200 000", "Demande de cotation", "Payé"], ["BC-1186", "Oxygène médical", "Air Liquide Sénégal", "9 700 000", "Appel d'offres", "Commandé"]] },
    form: { title: "Nouvelle demande d'achat", fields: [["objet", "Objet"], ["fournisseur", "Fournisseur", ["SEN-PNA", "Laborex Sénégal", "Medisen", "Air Liquide Sénégal"]], ["montant", "Montant estimé"], ["procedure", "Procédure", ["Demande de cotation", "Appel d'offres", "Achat public"]]], toast: "Demande d'achat créée et envoyée pour validation", initialStatus: "Demande" },
    side: { title: "Contrôles automatiques", tone: "ok", items: ["Disponibilité budgétaire vérifiée avant validation", "Seuils du code des marchés publics appliqués", "Rapprochement commande, livraison et facture"] },
  },
  restauration: {
    kpis: [["Repas servis aujourd'hui", "1 386"], ["Coût moyen d'un repas", "1 450 FCFA"], ["Gaspillage estimé", "8 %", "−5 points", "ok"], ["Satisfaction des patients", "3,9 / 5"]],
    table: { title: "Commandes de repas par service (déjeuner)", cols: [["service", "Service"], ["normal", "Normal"], ["diabetique", "Diabétique"], ["sans_sel", "Sans sel"], ["mixe", "Mixé"], ["statut", "Statut"]], status: "statut", flow: ["Commandé", "En préparation", "Livré"], search: false, rows: [["Médecine interne", "38", "9", "7", "2", "Livré"], ["Cardiologie", "11", "4", "12", "0", "Livré"], ["Pédiatrie", "44", "0", "0", "6", "En préparation"], ["Maternité", "52", "3", "4", "0", "En préparation"], ["Chirurgie", "29", "2", "3", "5", "Commandé"], ["Néphrologie", "6", "2", "8", "0", "Commandé"]] },
    side: { title: "Menu du jour", items: ["Thiéboudienne (régime normal)", "Poisson grillé, riz et légumes vapeur (sans sel)", "Bouillie de mil (pédiatrie, petit-déjeuner)"] },
  },
  /* ------------------------------------------------ Technique */
  biomedical: {
    kpis: [["Équipements suivis", "1 842"], ["Disponibilité des équipements critiques", "94 %", "", "ok"], ["Pannes ouvertes", "14", "", "warn"], ["Maintenances préventives à jour", "88 %"]],
    table: { title: "Interventions sur les équipements", filter: "criticite", cols: [["equip", "Équipement"], ["service", "Service"], ["probleme", "Problème"], ["criticite", "Criticité"], ["delai", "Ouverte depuis"], ["statut", "Statut"]], status: "statut", flow: ["Signalée", "Diagnostic", "Pièce commandée", "Réparée"], rows: [["Scanner Siemens Somatom", "Imagerie", "Tube à rayons X en fin de vie", "Critique", "3 jours", "Pièce commandée"], ["Respirateur Dräger n° 4", "Réanimation", "Alarme de pression", "Critique", "5 h", "Diagnostic"], ["Générateur de dialyse n° 7", "Néphrologie", "Fuite", "Haute", "1 jour", "Signalée"], ["Autoclave n° 1", "Stérilisation", "Maintenance préventive", "Haute", "—", "Réparée"], ["Échographe Mindray", "Maternité", "Sonde défectueuse", "Moyenne", "6 jours", "Pièce commandée"], ["Moniteur multiparamètre", "Urgences", "Écran", "Moyenne", "2 jours", "Diagnostic"]] },
    form: { title: "Signaler une panne", fields: [["equip", "Équipement"], ["service", "Service", ["Urgences", "Réanimation", "Bloc", "Imagerie", "Laboratoire", "Maternité"]], ["probleme", "Description"], ["criticite", "Criticité", ["Critique", "Haute", "Moyenne", "Basse"]]], toast: "Panne signalée : le technicien biomédical de garde est prévenu", initialStatus: "Signalée" },
    side: { title: "Inventaire", items: ["Chaque équipement a sa fiche : achat, contrat, historique", "QR code collé sur l'appareil pour signaler une panne", "Coût total de possession calculé"] },
  },
  batiments: {
    kpis: [["Demandes de travaux ouvertes", "41"], ["Délai moyen d'intervention", "2,3 jours"], ["Consommation d'électricité", "−12 %", "grâce au solaire", "ok"], ["Groupes électrogènes testés", "3 / 3", "", "ok"]],
    table: { title: "Demandes d'intervention", filter: "corps", cols: [["num", "N°"], ["lieu", "Lieu"], ["corps", "Corps de métier"], ["objet", "Objet"], ["priorite", "Priorité"], ["statut", "Statut"]], status: "statut", flow: ["Demandée", "Planifiée", "En cours", "Terminée"], rows: [["TR-551", "Bloc 2", "Climatisation", "Température à 27 °C", "Urgente", "En cours"], ["TR-552", "Pédiatrie, salle 4", "Plomberie", "Fuite sous le lavabo", "Normale", "Planifiée"], ["TR-553", "Urgences", "Électricité", "Prises hors service box 3", "Urgente", "Demandée"], ["TR-549", "Maternité", "Fluides médicaux", "Prise d'oxygène murale", "Urgente", "Terminée"], ["TR-554", "Parking", "Voirie", "Éclairage", "Basse", "Demandée"]] },
    form: { title: "Nouvelle demande de travaux", fields: [["lieu", "Lieu"], ["corps", "Corps de métier", ["Électricité", "Plomberie", "Climatisation", "Fluides médicaux", "Menuiserie"]], ["objet", "Objet"], ["priorite", "Priorité", ["Urgente", "Normale", "Basse"]]], toast: "Demande enregistrée et transmise à l'équipe technique", initialStatus: "Demandée" },
  },
  hygiene: {
    kpis: [["Infections associées aux soins", "3,1 %", "objectif < 5 %", "ok"], ["Consommation de solution hydro-alcoolique", "18 l / 1000 j", "+40 %", "ok"], ["Bactéries multirésistantes", "9 patients", "en isolement", "warn"], ["Audits d'hygiène ce mois", "12"]],
    chart: { title: "Taux d'infections associées aux soins (%)", kind: "lines", series: [{ name: "Taux", values: [5.4, 5.1, 4.9, 4.6, 4.4, 4.1, 3.9, 3.8, 3.6, 3.4, 3.2, 3.1] }], ref: { value: 5, label: "seuil 5 %" } },
    table: { title: "Surveillance des infections", cols: [["patient", "Patient"], ["service", "Service"], ["infection", "Infection"], ["germe", "Germe"], ["mesure", "Mesure"], ["statut", "Statut"]], status: "statut", rows: [["Homme, 61 ans", "Réanimation", "Pneumopathie sous ventilation", "Klebsiella BLSE", "Isolement contact", "Actif"], ["Femme, 34 ans", "Maternité", "Infection du site opératoire", "Staphylocoque doré", "Soins de plaie", "Actif"], ["Homme, 72 ans", "Médecine", "Infection urinaire sur sonde", "E. coli", "Retrait de la sonde", "Résolu"], ["Nouveau-né, 6 j", "Néonatologie", "Septicémie", "Klebsiella", "Isolement, enquête", "Actif"]] },
    side: { title: "Alerte du CLIN", tone: "danger", items: ["2 Klebsiella BLSE en 10 jours en réanimation et en néonatologie : enquête ouverte"] },
  },
  ambulances: {
    kpis: [["Ambulances", "6", "4 disponibles"], ["Sorties aujourd'hui", "17"], ["Délai moyen de départ", "7 min", "", "ok"], ["Transferts inter-hôpitaux", "5"]],
    table: { title: "Missions", cols: [["vehicule", "Véhicule"], ["mission", "Mission"], ["depart", "Départ"], ["destination", "Destination"], ["equipe", "Équipe"], ["statut", "Statut"]], status: "statut", flow: ["Demandée", "Équipe en route", "Patient à bord", "Arrivée", "Terminée"], rows: [["AMB-01", "Transfert — pré-éclampsie", "PS Yeumbeul", "Maternité", "Ababacar Seck, IDE Diallo", "Patient à bord"], ["AMB-02", "Transfert vers dialyse", "Maternité", "Hôpital Aristide Le Dantec", "Modou Cissé", "Équipe en route"], ["AMB-03", "Retour à domicile", "Médecine", "Keur Massar", "Alioune Mbengue", "Terminée"], ["AMB-04", "Disponible", "—", "—", "—", "Disponible"], ["AMB-05", "Maintenance", "—", "—", "—", "Indisponible"], ["AMB-06", "Disponible", "—", "—", "—", "Disponible"]] },
    side: { title: "Coordination", items: ["Lien avec le SAMU national (1515)", "Position GPS des véhicules", "Carburant et kilométrage suivis par véhicule"] },
  },
  /* ------------------------------------------------ RH */
  personnel: {
    kpis: [["Agents", "1 146"], ["Médecins", "142"], ["Infirmiers et sages-femmes", "468"], ["Absentéisme", "4,8 %", "", "warn"]],
    chart: { title: "Effectifs par catégorie", kind: "hbars", items: [["Infirmiers", 371], ["Aides-soignants", 214], ["Médecins", 142], ["Sages-femmes", 97], ["Techniciens", 88], ["Administratifs", 156], ["Services généraux", 78]] },
    table: { title: "Agents", filter: "service", cols: [["nom", "Nom"], ["fonction", "Fonction"], ["service", "Service"], ["statut_adm", "Statut"], ["anciennete", "Ancienneté"], ["statut", "Situation"]], status: "statut", rows: [["Dr Cheikh FALL", "Médecin interniste", "Médecine", "Fonctionnaire", "12 ans", "En poste"], ["Khady DIOUF", "Infirmière", "Médecine", "Contractuelle", "6 ans", "En poste"], ["Dr Awa SECK", "Biologiste", "Laboratoire", "Fonctionnaire", "9 ans", "En poste"], ["Ousmane FAYE", "Infirmier", "Réanimation", "Fonctionnaire", "14 ans", "Congé"], ["Mariama BA", "Sage-femme", "Maternité", "Contractuelle", "3 ans", "En poste"], ["Dr Ibrahima KANE", "Anesthésiste", "Bloc", "Fonctionnaire", "18 ans", "Formation"], ["Moussa NDIAYE", "Agent d'accueil", "Admissions", "Contractuel", "2 ans", "En poste"], ["Dr Sophie NDIAYE", "Pharmacienne", "Pharmacie", "Fonctionnaire", "11 ans", "En poste"]] },
    form: { title: "Nouvel agent", fields: [["nom", "Nom"], ["fonction", "Fonction"], ["service", "Service", ["Médecine", "Urgences", "Maternité", "Pédiatrie", "Laboratoire", "Pharmacie"]], ["statut_adm", "Statut", ["Fonctionnaire", "Contractuel", "Stagiaire"]]], toast: "Agent créé : compte informatique et droits attribués selon la fonction", initialStatus: "En poste" },
  },
  plannings: {
    kpis: [["Postes à couvrir cette semaine", "1 512"], ["Couverts", "98,6 %", "", "ok"], ["Trous dans le planning", "21", "", "warn"], ["Heures supplémentaires", "312 h"]],
    table: { title: "Garde de cette nuit", filter: "service", cols: [["service", "Service"], ["medecin", "Médecin de garde"], ["infirmiers", "Infirmiers"], ["telephone", "Joignable"], ["statut", "Statut"]], status: "statut", rows: [["Urgences", "Dr Mamadou THIAM", "4", "77 812 44 10", "Complet"], ["Réanimation", "Dr Ibrahima KANE", "3", "77 640 12 98", "Complet"], ["Maternité", "Dr Ndèye SOW", "3 sages-femmes", "76 220 31 07", "Complet"], ["Pédiatrie", "Dr Aliou CAMARA", "2", "78 455 90 21", "Incomplet"], ["Médecine", "Dr Cheikh FALL (astreinte)", "2", "77 301 55 82", "Complet"], ["Bloc", "Dr Babacar SALL", "2", "77 908 66 13", "Complet"]] },
    side: { title: "Règles appliquées", items: ["Repos de sécurité après une garde respecté", "Équité des gardes de week-end", "Échanges de garde validés par le chef de service", "Planning visible sur le téléphone de chaque agent"] },
  },
  paie: {
    kpis: [["Masse salariale de novembre", "412 M FCFA"], ["Primes de garde", "38 M FCFA"], ["Bulletins générés", "1 146", "", "ok"], ["Écarts détectés avant paiement", "7", "", "warn"]],
    chart: { title: "Masse salariale mensuelle (M FCFA)", kind: "bars", values: [398, 401, 400, 402, 405, 404, 406, 408, 409, 410, 411, 412] },
    table: { title: "Contrôles de la paie de novembre", cols: [["agent", "Agent"], ["controle", "Contrôle"], ["detail", "Détail"], ["statut", "Statut"]], status: "statut", rows: [["Agent n° 4821", "Primes de garde", "14 gardes payées, 11 au planning", "À vérifier"], ["Agent n° 3310", "Agent sorti des effectifs", "Toujours en paie depuis 2 mois", "À vérifier"], ["Agent n° 2207", "Avancement", "Échelon non appliqué", "Corrigé"], ["Agent n° 5102", "Doublon de compte bancaire", "Même compte que l'agent 5099", "À vérifier"]] },
    side: { title: "Déclarations", tone: "ok", items: ["IPRES et Caisse de sécurité sociale générées", "Impôt sur le revenu calculé", "Virement bancaire et paiement mobile"] },
  },
  formation: {
    kpis: [["Agents formés en 2026", "684"], ["Heures de formation", "9 420"], ["Formation au logiciel", "92 %", "des utilisateurs", "ok"], ["Certificats expirant bientôt", "31", "réanimation, radioprotection", "warn"]],
    table: { title: "Plan de formation", filter: "theme", cols: [["session", "Session"], ["theme", "Thème"], ["public", "Public"], ["date", "Date"], ["places", "Inscrits"], ["statut", "Statut"]], status: "statut", rows: [["Prise en main de Gravity Santé — médecins", "Logiciel", "Médecins", "18/11", "24 / 25", "Ouverte"], ["Gestes d'urgence (AFGSU)", "Urgence", "Tous soignants", "21/11", "30 / 30", "Complète"], ["Hygiène des mains et précautions", "Hygiène", "Tous agents", "25/11", "41 / 60", "Ouverte"], ["Réanimation néonatale", "Maternité", "Sages-femmes", "02/12", "12 / 16", "Ouverte"], ["Facturation et tiers payant", "Logiciel", "Caissiers, facturiers", "04/12", "18 / 20", "Ouverte"], ["Radioprotection", "Réglementaire", "Imagerie", "10/12", "8 / 10", "Ouverte"]] },
    form: { title: "Nouvelle session", fields: [["session", "Intitulé"], ["theme", "Thème", ["Logiciel", "Urgence", "Hygiène", "Maternité", "Réglementaire"]], ["public", "Public"], ["date", "Date"]], toast: "Session créée, invitations envoyées", initialStatus: "Ouverte" },
  },
  /* ------------------------------------------------ Pilotage */
  qualite: {
    kpis: [["Événements indésirables déclarés", "64", "ce trimestre"], ["Analysés sous 30 jours", "86 %", "", "ok"], ["Satisfaction des patients", "78 %", "+9 points", "ok"], ["Plaintes", "11", "délai de réponse 6 j"]],
    table: { title: "Événements indésirables", filter: "type", cols: [["num", "N°"], ["type", "Type"], ["service", "Service"], ["gravite", "Gravité"], ["description", "Description"], ["statut", "Statut"]], status: "statut", flow: ["Déclaré", "En analyse", "Actions définies", "Clôturé"], rows: [["EI-0144", "Médicament", "Médecine", "Modérée", "Dose de paracétamol administrée en double", "Actions définies"], ["EI-0145", "Chute", "Gériatrie", "Mineure", "Chute de lit la nuit, sans lésion", "En analyse"], ["EI-0146", "Identification", "Laboratoire", "Grave", "Tube mal étiqueté, détecté avant résultat", "En analyse"], ["EI-0147", "Matériel", "Bloc", "Modérée", "Bistouri électrique défaillant", "Déclaré"], ["EI-0140", "Infection", "Maternité", "Modérée", "Infection de cicatrice", "Clôturé"]] },
    form: { title: "Déclarer un événement", fields: [["type", "Type", ["Médicament", "Chute", "Identification", "Matériel", "Infection", "Autre"]], ["service", "Service"], ["gravite", "Gravité", ["Mineure", "Modérée", "Grave", "Critique"]], ["description", "Que s'est-il passé ?"]], toast: "Déclaration anonyme enregistrée et transmise à la cellule qualité", initialStatus: "Déclaré" },
    side: { title: "Indicateurs de qualité", tone: "ok", items: ["Check-list au bloc : 91 %", "Dossiers complets à la sortie : 88 %", "Douleur évaluée : 82 %"] },
  },
  codage: {
    kpis: [["Séjours codés", "94 %", "sous 15 jours", "ok"], ["Codes suggérés acceptés", "78 %"], ["Diagnostic principal manquant", "37 séjours", "", "warn"], ["Classification", "CIM-11"]],
    table: { title: "Séjours à coder", cols: [["sejour", "Séjour"], ["service", "Service"], ["suggestion", "Code suggéré"], ["libelle", "Libellé"], ["confiance", "Confiance"], ["statut", "Statut"]], status: "statut", flow: ["À coder", "Suggéré", "Validé"], rows: [["S-26-8812", "Médecine", "1F40", "Paludisme à P. falciparum", "96 %", "Suggéré"], ["S-26-8813", "Cardiologie", "BD10", "Insuffisance cardiaque congestive", "91 %", "Suggéré"], ["S-26-8814", "Pédiatrie", "CA40", "Pneumopathie", "88 %", "Suggéré"], ["S-26-8815", "Maternité", "JB0Y", "Accouchement par voie basse", "99 %", "Validé"], ["S-26-8816", "Chirurgie", "DB10", "Appendicite aiguë", "94 %", "À coder"]] },
    side: { title: "Le codage sert à", items: ["Les statistiques nationales de morbidité", "Le financement à l'activité et à la performance", "La recherche et l'épidémiologie"] },
  },
  entrepot: {
    kpis: [["Données disponibles", "6 ans d'historique"], ["Rapports enregistrés", "142"], ["Utilisateurs autorisés", "38"], ["Mise à jour", "chaque nuit"]],
    chart: { title: "Admissions mensuelles (milliers)", kind: "lines", series: [{ name: "2026", values: sv("admissions", 0.001) }, { name: "2025", values: sv("admissions", 0.00091) }] },
    table: { title: "Rapports enregistrés", filter: "auteur", cols: [["rapport", "Rapport"], ["auteur", "Auteur"], ["frequence", "Fréquence"], ["dernier", "Dernière exécution"]], rows: [["Durée moyenne de séjour par service et par diagnostic", "Direction", "Mensuelle", "01/11"], ["Réadmissions à 30 jours", "Qualité", "Mensuelle", "01/11"], ["Consommation d'antibiotiques par service", "Pharmacie", "Mensuelle", "01/11"], ["Délais aux urgences par niveau de tri", "Urgences", "Hebdomadaire", "11/11"], ["Recettes par payeur", "Finances", "Hebdomadaire", "11/11"], ["Patients drépanocytaires : crises par an", "Hématologie", "Annuelle", "02/01"]] },
    side: { title: "Explorer sans programmer", items: ["Glisser-déposer des indicateurs et des filtres", "Export vers Excel", "Données anonymisées pour les usages statistiques"] },
  },
  recherche: {
    kpis: [["Études en cours", "14"], ["Patients inclus", "1 286"], ["Publications 2026", "23"], ["Avis du comité d'éthique", "100 %", "pour chaque étude", "ok"]],
    table: { title: "Études cliniques", filter: "domaine", cols: [["etude", "Étude"], ["domaine", "Domaine"], ["investigateur", "Investigateur"], ["inclus", "Inclus"], ["cible", "Objectif"], ["statut", "Statut"]], status: "statut", rows: [["Hydroxyurée chez l'enfant drépanocytaire", "Hématologie", "Pr Fatou Diagne", "212", "300", "Inclusion"], ["Paludisme grave : artésunate et prise en charge précoce", "Infectiologie", "Pr Moussa Seydi", "386", "400", "Inclusion"], ["Hypertension non contrôlée en milieu urbain", "Cardiologie", "Dr Aliou Ndiaye", "540", "500", "Analyse"], ["Mortalité néonatale : facteurs évitables", "Néonatologie", "Dr Ndèye Sow", "148", "250", "Inclusion"], ["Dépistage du cancer du col par IVA", "Gynécologie", "Dr Mariama Diallo", "0", "1000", "Autorisation"]] },
    side: { title: "Sur la plateforme", items: ["Sélection des patients éligibles à partir des dossiers", "Consentement électronique", "Données pseudonymisées pour les chercheurs"] },
  },
  enseignement: {
    kpis: [["Étudiants en stage", "214"], ["Internes", "46"], ["Évaluations de stage", "92 %", "remplies", "ok"], ["Facultés partenaires", "4", "UCAD, UGB, UASZ, UADB"]],
    table: { title: "Stagiaires", filter: "service", cols: [["nom", "Étudiant"], ["niveau", "Niveau"], ["service", "Service"], ["tuteur", "Tuteur"], ["periode", "Période"], ["statut", "Statut"]], status: "statut", rows: [["Aïda Ndoye", "Interne, 2e année", "Médecine", "Dr Cheikh Fall", "Nov. – avril", "En stage"], ["Lamine Sarr", "DES de chirurgie", "Chirurgie", "Pr Ousmane Ka", "Nov. – avril", "En stage"], ["Rokhaya Diop", "École de sages-femmes", "Maternité", "Mariama Ba", "Nov. – déc.", "En stage"], ["Assane Kébé", "Étudiant en 5e année", "Pédiatrie", "Dr Aliou Camara", "Oct. – déc.", "Évaluation"], ["Bineta Gaye", "École d'infirmiers (ENDSS)", "Urgences", "Khady Diouf", "Nov. – déc.", "En stage"]] },
    side: { title: "Droits encadrés", items: ["Les étudiants écrivent dans le dossier, le tuteur valide", "Prescriptions des étudiants contresignées", "Carnet de stage numérique"] },
  },
};
export const _g = { Badge, Input };
