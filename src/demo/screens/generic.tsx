"use client";
import { useState, type ReactNode } from "react";
import { MONTHS } from "../data";
import { ModuleHead } from "../shell";
import { useDemo } from "../store";
import { Badge, Bars, Btn, Drawer, Field, HBars, Input, KV, Kpi, Lines, Panel, Select, Status, Table, Tabs, cx } from "../ui";

type Row = Record<string, string> & { id: string };
type SubTable = { id: string; label: string; cols: [string, string][]; rows: string[][]; status?: string; note?: string };
export type GenConfig = {
  kpis: [string, string, string?, ("ok" | "warn" | "danger" | "neutral")?][];
  chart?: { title: string; kind: "bars" | "lines" | "hbars"; values?: number[]; labels?: string[]; series?: { name: string; values: number[] }[]; items?: [string, number][]; unit?: string; ref?: { value: number; label: string } };
  table: { title: string; cols: [string, string][]; rows: string[][]; status?: string; flow?: string[]; search?: boolean; filter?: string };
  form?: { title: string; fields: [string, string, string[]?][]; toast: string; initialStatus?: string };
  side?: { title: string; items: string[]; tone?: "info" | "warn" | "ok" | "danger" };
  tabs?: SubTable[];
  extra?: ReactNode;
};
type Ev = { t: string; who: string; what: string };

function SubTableView({ t }: { t: SubTable }) {
  const rows = t.rows.map((r, i) => ({ id: String(i), ...Object.fromEntries(t.cols.map(([k], j) => [k, r[j] ?? ""])) }) as Row);
  return (
    <Panel title={t.label} sub={t.note} pad={false}>
      <Table rows={rows} pageSize={12} search={(r) => Object.values(r).join(" ")} cols={t.cols.map(([k, l]) => ({ key: k, label: l, render: k === t.status ? (r: Row) => <Status s={r[k]} /> : k === t.cols[0][0] ? (r: Row) => <b>{r[k]}</b> : undefined }))} />
    </Panel>
  );
}

export function Generic({ id, cfg }: { id: string; cfg: GenConfig }) {
  const { toast } = useDemo();
  const [rows, setRows] = useState<Row[]>(() => cfg.table.rows.map((r, i) => ({ id: String(i), ...Object.fromEntries(cfg.table.cols.map(([k], j) => [k, r[j] ?? ""])) }) as Row));
  const [sel, setSel] = useState<Row | null>(null);
  const [open, setOpen] = useState(false);
  const [f, setF] = useState<Record<string, string>>({});
  const [tab, setTab] = useState("main");
  const [chip, setChip] = useState("");
  const [hist, setHist] = useState<Record<string, Ev[]>>({});
  const [note, setNote] = useState("");
  const st = cfg.table.status;
  const flow = cfg.table.flow;
  const nextOf = (s: string) => (flow ? flow[flow.indexOf(s) + 1] : undefined);
  const cur = sel ? rows.find((r) => r.id === sel.id) : undefined;
  const filterKey = cfg.table.filter;
  const opts = filterKey ? Array.from(new Set(rows.map((r) => r[filterKey]))) : [];
  const counts = st ? Array.from(new Set(rows.map((r) => r[st]))).map((v) => [v, rows.filter((r) => r[st] === v).length] as const) : [];
  const shown = chip && st ? rows.filter((r) => r[st] === chip) : rows;
  const log = (rid: string, what: string) => setHist((h) => ({ ...h, [rid]: [{ t: "à l'instant", who: "Mme Aïssatou SOW", what }, ...(h[rid] ?? [])] }));
  const advance = (r: Row) => { if (!st) return; const n = nextOf(r[st]); if (!n) return; setRows((rs) => rs.map((x) => (x.id === r.id ? { ...x, [st]: n } : x))); log(r.id, `Statut : ${r[st]} → ${n}`); toast(`Statut mis à jour : ${n}`); };
  const baseHist = (r: Row): Ev[] => [{ t: "il y a 2 j", who: "Création", what: `Enregistrement de « ${r[cfg.table.cols[0][0]]} »` }, ...(st ? [{ t: "il y a 1 j", who: "Responsable du service", what: `Statut : ${r[st]}` }] : [])];
  const main = (
    <>
      {counts.length > 1 && <div className="mb-4 flex flex-wrap gap-2">
        <button onClick={() => setChip("")} className={cx("rounded-full border px-3 py-1 text-xs font-semibold", !chip ? "border-primary bg-primary text-white" : "border-line bg-surface")}>Tous · {rows.length}</button>
        {counts.map(([v, n]) => <button key={v} onClick={() => setChip(chip === v ? "" : v)} className={cx("rounded-full border px-3 py-1 text-xs font-semibold", chip === v ? "border-primary bg-primary text-white" : "border-line bg-surface")}>{v} · {n}</button>)}
      </div>}
      <div className={cfg.side || cfg.chart ? "grid gap-6 xl:grid-cols-[1fr_380px]" : ""}>
        <Panel title={cfg.table.title} pad={false} actions={<Btn sm v="ghost" onClick={() => toast("Export Excel généré")}>⇩ Exporter</Btn>}>
          <Table rows={shown} onRow={setSel} pageSize={10}
            search={cfg.table.search === false ? undefined : (r) => Object.values(r).join(" ")}
            filters={filterKey ? [{ label: cfg.table.cols.find(([k]) => k === filterKey)?.[1] ?? "", options: opts, get: (r) => r[filterKey] }] : undefined}
            cols={[...cfg.table.cols.map(([k, l]) => ({ key: k, label: l, render: k === st ? (r: Row) => <Status s={r[k]} /> : k === cfg.table.cols[0][0] ? (r: Row) => <b>{r[k]}</b> : undefined })),
              ...(flow && st ? [{ key: "_next", label: "", render: (r: Row) => nextOf(r[st]) ? <Btn sm v="soft" onClick={(e) => { e.stopPropagation(); advance(r); }}>→ {nextOf(r[st])}</Btn> : null }] : [])]} />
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
    </>
  );
  return (
    <>
      <ModuleHead id={id} actions={cfg.form && <Btn onClick={() => { setF({}); setOpen(true); }}>+ {cfg.form.title}</Btn>} />
      <div className={`mb-6 grid grid-cols-2 gap-4 ${cfg.kpis.length >= 4 ? "lg:grid-cols-4" : "lg:grid-cols-3"}`}>
        {cfg.kpis.map(([l, v, h, t]) => <Kpi key={l} label={l} value={v} hint={h} tone={t} />)}
      </div>
      {cfg.tabs?.length ? <>
        <Tabs value={tab} onChange={setTab} tabs={[{ id: "main", label: cfg.table.title, count: rows.length }, ...cfg.tabs.map((t) => ({ id: t.id, label: t.label, count: t.rows.length }))]} />
        <div className="mt-5">{tab === "main" ? main : <SubTableView t={cfg.tabs.find((t) => t.id === tab)!} />}</div>
      </> : main}
      <Drawer open={!!cur} onClose={() => { setSel(null); setNote(""); }} title={cur ? cur[cfg.table.cols[0][0]] : ""} footer={cur && <><Btn v="secondary" onClick={() => toast("Fiche imprimée")}>🖨 Imprimer</Btn>{st && nextOf(cur[st]) && <Btn onClick={() => advance(cur)}>Passer à « {nextOf(cur[st])} »</Btn>}</>}>
        {cur && <>
          <KV items={cfg.table.cols.map(([k, l]) => [l, k === st ? <Status s={cur[k]} /> : cur[k] || "—"])} />
          {flow && st && <div className="mt-6"><div className="mb-2 text-xs font-semibold uppercase text-muted">Circuit</div><div className="flex flex-wrap items-center gap-1 text-xs">{flow.map((s, i) => <span key={s} className="flex items-center gap-1"><span className={`rounded-full px-2.5 py-1 font-semibold ${flow.indexOf(cur[st]) >= i ? "bg-primary text-white" : "bg-bg text-muted"}`}>{s}</span>{i < flow.length - 1 && <span className="text-muted">→</span>}</span>)}</div></div>}
          <div className="mt-6"><div className="mb-2 text-xs font-semibold uppercase text-muted">Commentaires et historique</div>
            <div className="flex gap-2"><Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ajouter un commentaire…" /><Btn disabled={!note} onClick={() => { log(cur.id, `Commentaire : ${note}`); setNote(""); }}>Ajouter</Btn></div>
            <ol className="relative ml-2 mt-4 border-l-2 border-line">{[...(hist[cur.id] ?? []), ...baseHist(cur)].map((e, k) => <li key={k} className="mb-3 ml-4 text-sm"><span className="absolute -left-[6px] mt-1.5 h-2.5 w-2.5 rounded-full bg-primary" /><div className="text-xs text-muted">{e.t} · {e.who}</div>{e.what}</li>)}</ol>
          </div>
        </>}
      </Drawer>
      {cfg.form && <Drawer open={open} onClose={() => setOpen(false)} title={cfg.form.title} footer={<><Btn v="secondary" onClick={() => setOpen(false)}>Annuler</Btn><Btn onClick={() => { const r = { id: String(Date.now()), ...Object.fromEntries(cfg.table.cols.map(([k]) => [k, f[k] ?? ""])) } as Row; if (st && cfg.form!.initialStatus) r[st] = cfg.form!.initialStatus; setRows([r, ...rows]); setOpen(false); toast(cfg.form!.toast); }}>Enregistrer</Btn></>}>
        <div className="grid gap-4">{cfg.form.fields.map(([k, l, o]) => <Field key={k} label={l}>{o ? <Select value={f[k] ?? ""} onChange={(e) => setF({ ...f, [k]: e.target.value })}><option value="">Choisir…</option>{o.map((x) => <option key={x}>{x}</option>)}</Select> : <Input value={f[k] ?? ""} onChange={(e) => setF({ ...f, [k]: e.target.value })} />}</Field>)}</div>
      </Drawer>}
    </>
  );
}


export const GEN: Record<string, GenConfig> = {
  /* ------------------------------------------------ Soins */
  specialites: {
    kpis: [["Spécialités couvertes", "24"], ["Consultations spécialisées / mois", "6 240"], ["Délai moyen d'un rendez-vous", "9 jours", "−12 jours", "ok"], ["Formulaires de spécialité", "38"]],
    chart: { title: "Consultations par spécialité (ce mois)", kind: "hbars", items: [["Cardiologie", 812], ["Pédiatrie", 1240], ["Gynécologie", 1105], ["Ophtalmologie", 684], ["ORL", 402], ["Dermatologie", 377], ["Néphrologie et dialyse", 290], ["Psychiatrie", 233], ["Odontologie", 512]] },
    table: { title: "Formulaires de spécialité disponibles", filter: "spec", cols: [["form", "Formulaire"], ["spec", "Spécialité"], ["contenu", "Contenu"], ["usage", "Utilisations / mois"]], rows: [["Bilan cardiologique et ECG", "Cardiologie", "Facteurs de risque, ECG, échographie cardiaque, score de risque", "640"], ["Séance d'hémodialyse", "Néphrologie et dialyse", "Poids sec, accès vasculaire, paramètres de la séance", "1 150"], ["Examen ophtalmologique", "Ophtalmologie", "Acuité visuelle, tension oculaire, fond d'œil", "684"], ["Schéma dentaire", "Odontologie", "Odontogramme interactif, actes par dent", "512"], ["Courbe de croissance", "Pédiatrie", "Poids, taille, périmètre crânien, courbes OMS", "1 240"], ["Consultation prénatale", "Gynécologie", "Âge gestationnel, hauteur utérine, BCF, CPN1 à CPN8", "980"], ["Évaluation psychiatrique", "Psychiatrie", "Échelles validées, risque suicidaire, plan de soins", "233"], ["Audiogramme", "ORL", "Seuils auditifs par fréquence", "160"], ["Suivi de la drépanocytose", "Hématologie", "Crises, transfusions, hydroxyurée, dépistage", "210"], ["Bilan oncologique", "Oncologie", "Stade TNM, protocole de chimiothérapie, RCP", "145"]] },
    form: { title: "Nouveau formulaire", fields: [["form", "Nom du formulaire"], ["spec", "Spécialité", ["Cardiologie", "Pédiatrie", "Gynécologie", "Ophtalmologie", "Hématologie", "Oncologie"]], ["contenu", "Contenu"]], toast: "Formulaire créé sans développement : disponible immédiatement dans les dossiers" },
  },
  /* ------------------------------------------------ Médico-technique */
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
  couts: {
    kpis: [["Coût moyen d'une journée d'hospitalisation", "48 600 FCFA"], ["Coût moyen d'une consultation", "7 900 FCFA"], ["Coût d'un accouchement", "61 000 FCFA"], ["Coût d'une césarienne", "212 000 FCFA", "tarif forfaitaire : 85 000", "warn"]],
    chart: { title: "Résultat par service (M FCFA, ce trimestre)", kind: "hbars", items: [["Imagerie", 64], ["Laboratoire", 51], ["Chirurgie", 22], ["Médecine interne", 8], ["Pédiatrie", -14], ["Maternité", -31], ["Urgences", -46]] },
    table: { title: "Coûts complets par activité", cols: [["activite", "Activité"], ["direct", "Coûts directs"], ["indirect", "Coûts indirects"], ["total", "Coût complet"], ["tarif", "Tarif actuel"], ["ecart", "Écart"]], search: false, rows: [["Consultation de médecine", "5 200", "2 700", "7 900", "5 000", "−2 900"], ["Journée en médecine", "31 400", "17 200", "48 600", "15 000", "−33 600"], ["Accouchement normal", "38 000", "23 000", "61 000", "25 000", "−36 000"], ["Césarienne", "139 000", "73 000", "212 000", "85 000", "−127 000"], ["Séance d'hémodialyse", "52 000", "18 000", "70 000", "Gratuite", "−70 000"], ["Scanner cérébral", "24 000", "11 000", "35 000", "60 000", "+25 000"]] },
    side: { title: "À quoi ça sert", items: ["Négocier les tarifs avec la SEN-CSU sur des chiffres réels", "Calculer le vrai coût des politiques de gratuité", "Préparer le financement à la performance"] },
  },
  /* ------------------------------------------------ Logistique */
  restauration: {
    kpis: [["Repas servis aujourd'hui", "1 386"], ["Coût moyen d'un repas", "1 450 FCFA"], ["Gaspillage estimé", "8 %", "−5 points", "ok"], ["Satisfaction des patients", "3,9 / 5"]],
    table: { title: "Commandes de repas par service (déjeuner)", cols: [["service", "Service"], ["normal", "Normal"], ["diabetique", "Diabétique"], ["sans_sel", "Sans sel"], ["mixe", "Mixé"], ["statut", "Statut"]], status: "statut", flow: ["Commandé", "En préparation", "Livré"], search: false, rows: [["Médecine interne", "38", "9", "7", "2", "Livré"], ["Cardiologie", "11", "4", "12", "0", "Livré"], ["Pédiatrie", "44", "0", "0", "6", "En préparation"], ["Maternité", "52", "3", "4", "0", "En préparation"], ["Chirurgie", "29", "2", "3", "5", "Commandé"], ["Néphrologie", "6", "2", "8", "0", "Commandé"]] },
    side: { title: "Menu du jour", items: ["Thiéboudienne (régime normal)", "Poisson grillé, riz et légumes vapeur (sans sel)", "Bouillie de mil (pédiatrie, petit-déjeuner)"] },
  },
  /* ------------------------------------------------ Technique */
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
  /* ------------------------------------------------ RH */
  formation: {
    kpis: [["Agents formés en 2026", "684"], ["Heures de formation", "9 420"], ["Formation au logiciel", "92 %", "des utilisateurs", "ok"], ["Certificats expirant bientôt", "31", "réanimation, radioprotection", "warn"]],
    table: { title: "Plan de formation", filter: "theme", cols: [["session", "Session"], ["theme", "Thème"], ["public", "Public"], ["date", "Date"], ["places", "Inscrits"], ["statut", "Statut"]], status: "statut", rows: [["Prise en main de Gravity Santé — médecins", "Logiciel", "Médecins", "18/11", "24 / 25", "Ouverte"], ["Gestes d'urgence (AFGSU)", "Urgence", "Tous soignants", "21/11", "30 / 30", "Complète"], ["Hygiène des mains et précautions", "Hygiène", "Tous agents", "25/11", "41 / 60", "Ouverte"], ["Réanimation néonatale", "Maternité", "Sages-femmes", "02/12", "12 / 16", "Ouverte"], ["Facturation et tiers payant", "Logiciel", "Caissiers, facturiers", "04/12", "18 / 20", "Ouverte"], ["Radioprotection", "Réglementaire", "Imagerie", "10/12", "8 / 10", "Ouverte"]] },
    form: { title: "Nouvelle session", fields: [["session", "Intitulé"], ["theme", "Thème", ["Logiciel", "Urgence", "Hygiène", "Maternité", "Réglementaire"]], ["public", "Public"], ["date", "Date"]], toast: "Session créée, invitations envoyées", initialStatus: "Ouverte" },
  },
  /* ------------------------------------------------ Pilotage */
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

/* ------------------------------------------------ Approfondissements : onglets et formulaires supplémentaires */
const add = (id: string, x: Partial<GenConfig>) => { if (GEN[id]) Object.assign(GEN[id], x); };
add("specialites", { tabs: [
  { id: "dialyse", label: "Planning de dialyse", status: "statut", cols: [["poste", "Poste"], ["matin", "Séance du matin"], ["midi", "Séance de midi"], ["soir", "Séance du soir"], ["statut", "État du générateur"]], rows: [["Générateur 1", "Moussa DIENG", "Awa FAYE", "Ibrahima SALL", "Disponible"], ["Générateur 2", "Fatou NDIAYE", "Omar SY", "—", "Disponible"], ["Générateur 3", "Coumba BA", "—", "Babacar GUEYE", "Disponible"], ["Générateur 4", "—", "—", "—", "En panne"], ["Générateur 5", "Mamadou KANE", "Seynabou DIOP", "Aliou CISSÉ", "Disponible"]], note: "Séances gratuites, suivies pour le remboursement par l'État" },
  { id: "rcp", label: "Réunions de concertation (RCP)", cols: [["date", "Date"], ["rcp", "RCP"], ["dossiers", "Dossiers"], ["decision", "Décisions"]], rows: [["18/11", "Oncologie digestive", "6", "2 chirurgies, 3 chimiothérapies, 1 soins de support"], ["20/11", "Gynéco-oncologie", "4", "Comptes rendus envoyés aux médecins traitants"], ["25/11", "Cardiologie — valvulopathies", "3", "1 évacuation sanitaire proposée"]] },
] });
add("programmes", { tabs: [
  { id: "relances", label: "Patients à relancer", status: "statut", cols: [["patient", "Patient"], ["prog", "Programme"], ["retard", "Retard"], ["canal", "Relance"], ["statut", "Statut"]], rows: [["Patient VIH n° 0412", "CNLS — VIH", "12 jours", "SMS + médiateur", "Relancé"], ["Patient TB n° 0088", "PNT — Tuberculose", "5 jours", "Agent communautaire", "En retard"], ["Enfant n° 2231", "PEV — Penta 3", "21 jours", "SMS aux parents", "Relancé"], ["Patient VIH n° 0517", "CNLS — VIH", "34 jours", "Visite à domicile", "En retard"], ["Patiente n° 1190", "SMNI — CPN4", "9 jours", "SMS", "À jour"]], note: "Les identités sont masquées dans les listes des programmes VIH" },
  { id: "stocks", label: "Intrants des programmes", status: "statut", cols: [["produit", "Produit"], ["prog", "Programme"], ["stock", "Stock"], ["couverture", "Couverture"], ["statut", "Statut"]], rows: [["TDR paludisme", "PNLP", "4 200", "3,1 mois", "Disponible"], ["ACT adulte", "PNLP", "860", "0,8 mois", "Stock bas"], ["TDF/3TC/DTG", "CNLS", "1 140 boîtes", "2,4 mois", "Disponible"], ["RHZE", "PNT", "310 boîtes", "1,9 mois", "Disponible"], ["Vaccin Penta", "PEV", "620 doses", "1,2 mois", "Stock bas"]] },
] });
add("nutrition", { form: { title: "Dépistage nutritionnel", fields: [["patient", "Patient"], ["service", "Service", ["Pédiatrie", "Médecine", "Chirurgie", "Néphrologie"]], ["mesure", "Mesure (PB, IMC, P/T)"], ["etat", "État", ["Normal", "Malnutrition modérée", "Malnutrition aiguë sévère", "Dénutrition"]]], toast: "Dépistage enregistré : diététicien prévenu si nécessaire", initialStatus: "En cours" } });
add("deces", { tabs: [
  { id: "morgue", label: "Morgue", status: "statut", cols: [["case", "Case"], ["defunt", "Défunt"], ["entree", "Entrée"], ["famille", "Famille prévenue"], ["statut", "Statut"]], rows: [["Case 1", "DC-0413", "15/11 06:40", "Oui, 07:15", "Occupé"], ["Case 2", "DC-0412", "14/11 22:10", "Oui", "Occupé"], ["Case 3", "—", "—", "—", "Libre"], ["Case 4", "DC-0408", "13/11 11:00", "Oui", "Occupé"], ["Case 5", "—", "—", "—", "Libre"]] },
  { id: "audits", label: "Revues de mortalité", cols: [["date", "Date"], ["cas", "Cas"], ["type", "Type de revue"], ["conclusion", "Conclusion"]], rows: [["12/11", "DC-0411", "Décès maternel (SDMR)", "Retard de transfusion : procédure banque de sang revue"], ["05/11", "DC-0398", "Décès néonatal", "Réanimation néonatale conforme"], ["28/10", "DC-0381", "Revue de morbi-mortalité chirurgicale", "Aucun écart"]] },
] });
add("anapath", { form: { title: "Nouveau prélèvement", fields: [["patient", "Patient"], ["type", "Type", ["Biopsie", "Pièce opératoire", "Frottis cervical", "Cytoponction"]], ["organe", "Organe"], ["service", "Demandeur", ["Chirurgie", "Gynécologie", "Urologie", "ORL"]]], toast: "Prélèvement enregistré, étiquette code-barres imprimée", initialStatus: "Reçu" } });
add("sterilisation", { tabs: [
  { id: "cycles", label: "Cycles d'autoclave", status: "statut", cols: [["cycle", "Cycle"], ["autoclave", "Autoclave"], ["heure", "Heure"], ["temp", "Plateau"], ["bowie", "Test Bowie-Dick"], ["statut", "Résultat"]], rows: [["2241", "Autoclave 1", "07:10", "134 °C · 18 min", "Conforme", "Conforme"], ["1108", "Autoclave 2", "07:45", "134 °C · 18 min", "Conforme", "Conforme"], ["1109", "Autoclave 2", "09:30", "134 °C · 18 min", "—", "Conforme"], ["2242", "Autoclave 1", "10:05", "131 °C · 12 min", "—", "Non conforme"]], note: "Un cycle non conforme bloque automatiquement la libération des boîtes" },
] });
add("restauration", { tabs: [
  { id: "menus", label: "Menus de la semaine", cols: [["jour", "Jour"], ["normal", "Normal"], ["diabetique", "Diabétique"], ["sans_sel", "Sans sel"]], rows: [["Lundi", "Thiéboudienne", "Poisson braisé, légumes", "Poisson vapeur, riz blanc"], ["Mardi", "Yassa poulet", "Poulet grillé, haricots verts", "Poulet sans sel, pommes de terre"], ["Mercredi", "Mafé", "Ragoût de légumes", "Légumes vapeur, couscous"], ["Jeudi", "Soupou kandja", "Soupe de légumes", "Soupe sans sel"], ["Vendredi", "Thiéboudienne", "Poisson grillé, riz complet", "Poisson vapeur"]] },
] });
add("hygiene", { tabs: [
  { id: "audits", label: "Audits d'hygiène", status: "statut", cols: [["service", "Service"], ["theme", "Thème"], ["date", "Date"], ["score", "Score"], ["statut", "Résultat"]], rows: [["Réanimation", "Hygiène des mains", "12/11", "86 %", "Conforme"], ["Bloc", "Tenue et circuits", "10/11", "91 %", "Conforme"], ["Maternité", "Précautions contact", "07/11", "68 %", "À surveiller"], ["Urgences", "Hygiène des mains", "04/11", "72 %", "À surveiller"], ["Néonatologie", "Entretien des couveuses", "01/11", "94 %", "Conforme"]] },
  { id: "dechets", label: "Déchets d'activités de soins", cols: [["filiere", "Filière"], ["poids", "Poids (semaine)"], ["collecte", "Collecte"], ["traitement", "Traitement"]], rows: [["Déchets infectieux (DASRI)", "1 240 kg", "Quotidienne", "Banaliseur sur site"], ["Piquants et tranchants", "180 kg", "Quotidienne", "Incinérateur agréé"], ["Déchets ménagers", "3 900 kg", "Quotidienne", "Filière municipale"], ["Produits chimiques", "35 kg", "Mensuelle", "Prestataire agréé"]] },
] });
add("ambulances", { form: { title: "Nouvelle mission", fields: [["vehicule", "Véhicule", ["AMB-04", "AMB-06"]], ["mission", "Mission"], ["depart", "Départ"], ["destination", "Destination"]], toast: "Mission créée : l'équipe est prévenue par SMS", initialStatus: "Demandée" } });
add("formation", { tabs: [
  { id: "habilitations", label: "Habilitations et certificats", status: "statut", cols: [["agent", "Agent"], ["certificat", "Certificat"], ["expire", "Expire le"], ["statut", "Statut"]], rows: [["Ousmane FAYE", "Réanimation avancée", "02/12/2026", "Stock bas"], ["Dr Babacar SALL", "Radioprotection", "15/01/2027", "Disponible"], ["Mariama BA", "Réanimation néonatale", "30/11/2026", "Stock bas"], ["Khady DIOUF", "Gestes d'urgence", "10/06/2027", "Disponible"]], note: "Rappel automatique 60 jours avant l'expiration" },
] });
add("codage", { tabs: [
  { id: "controle", label: "Contrôle qualité du codage", status: "statut", cols: [["sejour", "Séjour"], ["anomalie", "Anomalie détectée"], ["impact", "Impact"], ["statut", "Statut"]], rows: [["S-26-8790", "Diagnostic principal incompatible avec l'acte", "Statistique", "À vérifier"], ["S-26-8771", "Comorbidité non codée (diabète)", "Financement", "Corrigé"], ["S-26-8764", "Durée de séjour atypique (45 j)", "Contrôle", "À vérifier"]] },
] });
add("recherche", { tabs: [
  { id: "ethique", label: "Comité d'éthique", status: "statut", cols: [["protocole", "Protocole"], ["depot", "Dépôt"], ["avis", "Avis"], ["statut", "Statut"]], rows: [["Dépistage du cancer du col par IVA", "02/11", "En attente", "En cours"], ["Hydroxyurée chez l'enfant drépanocytaire — amendement 2", "15/10", "Favorable", "Terminé"]] },
] });
add("enseignement", { form: { title: "Nouveau stagiaire", fields: [["nom", "Étudiant"], ["niveau", "Niveau", ["Interne", "DES", "Étudiant en médecine", "École de sages-femmes", "École d'infirmiers"]], ["service", "Service", ["Médecine", "Chirurgie", "Pédiatrie", "Maternité", "Urgences"]], ["tuteur", "Tuteur"]], toast: "Stagiaire enregistré : compte étudiant avec droits limités créé", initialStatus: "En stage" } });
add("couts", { tabs: [
  { id: "services", label: "Compte de résultat par service", cols: [["service", "Service"], ["recettes", "Recettes (M FCFA)"], ["charges", "Charges (M FCFA)"], ["resultat", "Résultat"], ["cout_jour", "Coût d'une journée"]], rows: [["Imagerie", "112", "48", "+64", "—"], ["Laboratoire", "96", "45", "+51", "—"], ["Chirurgie", "141", "119", "+22", "52 000"], ["Médecine interne", "88", "80", "+8", "48 600"], ["Pédiatrie", "52", "66", "−14", "39 000"], ["Maternité", "61", "92", "−31", "44 000"], ["Urgences", "38", "84", "−46", "—"]] },
] });
