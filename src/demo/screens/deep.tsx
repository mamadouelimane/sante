"use client";
import { useEffect, useState } from "react";
import { MONTHS, rng, pick, int } from "../data";
import { BUDGET } from "../finance-data";
import { ModuleHead } from "../shell";
import { fcfa, useDemo } from "../store";
import { Badge, Bars, Btn, Drawer, Field, HBars, Input, KV, Kpi, Lines, Modal, Panel, Progress, Select, Status, Table, Tabs, Textarea, cx } from "../ui";

/* ================================================================ Réanimation */
type ReaBed = { id: string; name: string; age: number; diag: string; day: number; vent: boolean; amines: boolean; dialyse: boolean; sofa: number; gcs: number; base: { hr: number; pam: number; spo2: number; fr: number; t: number } };
const REA: ReaBed[] = [
  { id: "R1", name: "Moussa SOW", age: 54, diag: "Choc septique, pneumopathie", day: 3, vent: true, amines: true, dialyse: false, sofa: 11, gcs: 8, base: { hr: 118, pam: 62, spo2: 91, fr: 22, t: 38.9 } },
  { id: "R2", name: "Awa FALL", age: 31, diag: "Éclampsie, post-césarienne", day: 1, vent: true, amines: false, dialyse: false, sofa: 7, gcs: 9, base: { hr: 102, pam: 104, spo2: 97, fr: 18, t: 37.4 } },
  { id: "R3", name: "Ibrahima KANE", age: 67, diag: "AVC hémorragique", day: 5, vent: true, amines: false, dialyse: false, sofa: 9, gcs: 6, base: { hr: 84, pam: 92, spo2: 96, fr: 16, t: 37.8 } },
  { id: "R4", name: "Fatou NDIAYE", age: 9, diag: "Paludisme grave, coma", day: 2, vent: false, amines: false, dialyse: false, sofa: 6, gcs: 10, base: { hr: 128, pam: 74, spo2: 95, fr: 28, t: 38.4 } },
  { id: "R5", name: "Omar DIENG", age: 45, diag: "Polytraumatisme (route)", day: 4, vent: true, amines: true, dialyse: false, sofa: 10, gcs: 7, base: { hr: 112, pam: 66, spo2: 94, fr: 20, t: 37.9 } },
  { id: "R6", name: "Seynabou BA", age: 72, diag: "Insuffisance rénale aiguë", day: 6, vent: false, amines: false, dialyse: true, sofa: 8, gcs: 14, base: { hr: 88, pam: 82, spo2: 96, fr: 19, t: 37.1 } },
  { id: "R7", name: "Pape THIAM", age: 38, diag: "Intoxication médicamenteuse", day: 1, vent: false, amines: false, dialyse: false, sofa: 3, gcs: 13, base: { hr: 76, pam: 88, spo2: 98, fr: 15, t: 36.8 } },
  { id: "R8", name: "Mame Diarra TOURÉ", age: 61, diag: "Insuffisance respiratoire aiguë", day: 2, vent: false, amines: false, dialyse: false, sofa: 5, gcs: 15, base: { hr: 106, pam: 78, spo2: 89, fr: 30, t: 37.6 } },
];
const wave = (seed: number, t: number, amp: number) => amp * (Math.sin(t / 3 + seed) * 0.6 + Math.sin(t / 1.7 + seed * 2) * 0.4);
const vitals = (b: ReaBed, t: number) => { const s = Number(b.id.slice(1)); return { hr: Math.round(b.base.hr + wave(s, t, 6)), pam: Math.round(b.base.pam + wave(s + 1, t, 4)), spo2: Math.min(100, Math.round(b.base.spo2 + wave(s + 2, t, 1.6))), fr: Math.round(b.base.fr + wave(s + 3, t, 2)), t: +(b.base.t + wave(s + 4, t, 0.15)).toFixed(1) }; };
const alarmsOf = (v: ReturnType<typeof vitals>) => [v.spo2 < 92 && `SpO2 ${v.spo2} %`, v.pam < 65 && `PAM ${v.pam} mmHg`, v.hr > 125 && `FC ${v.hr}/min`, v.fr > 28 && `FR ${v.fr}/min`, v.t >= 39 && `T° ${v.t}`].filter(Boolean) as string[];
const GCS = { yeux: [["4", "Spontanée"], ["3", "À la demande"], ["2", "À la douleur"], ["1", "Aucune"]], verbal: [["5", "Orientée"], ["4", "Confuse"], ["3", "Inappropriée"], ["2", "Incompréhensible"], ["1", "Aucune"]], moteur: [["6", "Obéit"], ["5", "Localise"], ["4", "Évitement"], ["3", "Flexion"], ["2", "Extension"], ["1", "Aucune"]] };

export function Reanimation() {
  const { toast } = useDemo();
  const [t, setT] = useState(0);
  const [sel, setSel] = useState<string | null>(null);
  const [tab, setTab] = useState("courbes");
  const [pse, setPse] = useState<Record<string, number>>({ Noradrénaline: 0.3, Midazolam: 5, Fentanyl: 100, Insuline: 2 });
  const [gcs, setGcs] = useState({ yeux: "3", verbal: "2", moteur: "4" });
  useEffect(() => { const k = setInterval(() => setT((x) => x + 1), 2000); return () => clearInterval(k); }, []);
  const b = REA.find((x) => x.id === sel);
  const nAlarm = REA.filter((x) => alarmsOf(vitals(x, t)).length).length;
  const hours = Array.from({ length: 12 }, (_, k) => `${String((8 + k) % 24).padStart(2, "0")}h`);
  return (
    <>
      <ModuleHead id="reanimation" />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-5">
        <Kpi label="Lits occupés" value={`${REA.length} / 10`} hint="2 lits libres" />
        <Kpi label="Patients ventilés" value={REA.filter((x) => x.vent).length} />
        <Kpi label="Sous amines" value={REA.filter((x) => x.amines).length} />
        <Kpi label="Alarmes actives" value={nAlarm} tone={nAlarm ? "danger" : "ok"} hint="mise à jour toutes les 2 s" />
        <Kpi label="Mortalité standardisée" value="0,92" hint="attendu 1,00 (IGS II)" tone="ok" />
      </div>
      <Panel title="Centrale de surveillance" sub="Données reçues des moniteurs au lit (simulation en direct)" actions={<span className="flex items-center gap-1.5 text-xs font-semibold text-danger"><span className="h-2 w-2 animate-pulse rounded-full bg-danger" />EN DIRECT</span>}>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {REA.map((x) => { const v = vitals(x, t); const al = alarmsOf(v); return (
            <button key={x.id} onClick={() => setSel(x.id)} className={cx("rounded-xl border-2 bg-[#0d1714] p-3 text-left text-white transition hover:scale-[1.01]", al.length ? "border-danger animate-[pulse_2s_ease-in-out_infinite]" : "border-transparent")}>
              <div className="flex items-start justify-between"><div><b>{x.id} · {x.name}</b><div className="text-[11px] text-white/60">{x.age} ans · J{x.day} · {x.diag}</div></div><span className="rounded bg-white/10 px-1.5 text-[11px]">SOFA {x.sofa}</span></div>
              <div className="mt-2 grid grid-cols-3 gap-2 font-mono">
                <div><div className="text-[10px] text-[#4ade80]">FC</div><div className="text-2xl font-bold text-[#4ade80]">{v.hr}</div></div>
                <div><div className="text-[10px] text-[#f87171]">PAM</div><div className="text-2xl font-bold text-[#f87171]">{v.pam}</div></div>
                <div><div className="text-[10px] text-[#60a5fa]">SpO2</div><div className="text-2xl font-bold text-[#60a5fa]">{v.spo2}</div></div>
              </div>
              <div className="mt-1 flex gap-1.5 text-[10px]">{x.vent && <span className="rounded bg-white/15 px-1.5">Ventilé</span>}{x.amines && <span className="rounded bg-white/15 px-1.5">Amines</span>}{x.dialyse && <span className="rounded bg-white/15 px-1.5">Dialyse</span>}<span className="rounded bg-white/15 px-1.5">Glasgow {x.gcs}</span></div>
              {al.length > 0 && <div className="mt-2 rounded bg-danger px-2 py-1 text-xs font-bold">⚠ {al.join(" · ")}</div>}
            </button>); })}
        </div>
      </Panel>
      <Drawer wide open={!!b} onClose={() => setSel(null)} title={b ? `${b.id} — ${b.name}` : ""} footer={b && <Btn onClick={() => { toast("Transmission médicale enregistrée et visible par l'équipe de garde"); setSel(null); }}>Enregistrer la visite</Btn>}>
        {b && <>
          <div className="mb-4 flex flex-wrap gap-2 text-sm"><Badge>{b.age} ans</Badge><Badge>J{b.day}</Badge><Badge tone="violet">{b.diag}</Badge><Badge tone="danger">SOFA {b.sofa}</Badge></div>
          <Tabs value={tab} onChange={setTab} tabs={[{ id: "courbes", label: "Courbes 12 h" }, { id: "feuille", label: "Feuille de surveillance" }, { id: "pse", label: "Pousse-seringues" }, { id: "bilan", label: "Entrées / sorties" }, { id: "scores", label: "Scores" }]} />
          <div className="mt-4">
            {tab === "courbes" && <><Lines labels={hours} series={[{ name: "Fréquence cardiaque", values: hours.map((_, k) => vitals(b, k * 4).hr), color: "#16a34a" }, { name: "PAM", values: hours.map((_, k) => vitals(b, k * 4).pam), color: "#dc2626" }]} refLine={{ value: 65, label: "PAM 65" }} /><div className="mt-3"><Lines height={140} labels={hours} series={[{ name: "SpO2", values: hours.map((_, k) => vitals(b, k * 4).spo2), color: "#2563eb" }]} refLine={{ value: 92, label: "92 %" }} /></div></>}
            {tab === "feuille" && <div className="overflow-x-auto"><table className="w-full text-xs"><thead className="bg-bg text-muted"><tr><th className="px-2 py-1.5 text-left">Heure</th>{["FC", "PAM", "SpO2", "FR", "T°", "Diurèse (ml)", "Glycémie"].map((h) => <th key={h} className="px-2 py-1.5 text-right">{h}</th>)}</tr></thead><tbody className="divide-y divide-line">{hours.map((h, k) => { const v = vitals(b, k * 4); return <tr key={h}><td className="px-2 py-1 font-semibold">{h}</td><td className="px-2 text-right">{v.hr}</td><td className={cx("px-2 text-right", v.pam < 65 && "font-bold text-danger")}>{v.pam}</td><td className={cx("px-2 text-right", v.spo2 < 92 && "font-bold text-danger")}>{v.spo2}</td><td className="px-2 text-right">{v.fr}</td><td className="px-2 text-right">{v.t}</td><td className="px-2 text-right">{b.dialyse ? 10 : 40 + ((k * 13) % 35)}</td><td className="px-2 text-right">{(1.1 + ((k * 7) % 9) / 10).toFixed(1)}</td></tr>; })}</tbody></table></div>}
            {tab === "pse" && <ul className="flex flex-col gap-2">{Object.entries(pse).map(([drug, v]) => { const unit = drug === "Noradrénaline" ? "µg/kg/min" : drug === "Fentanyl" ? "µg/h" : "UI/h"; const step = drug === "Noradrénaline" ? 0.05 : drug === "Fentanyl" ? 25 : 1; return <li key={drug} className="flex items-center justify-between rounded-xl border border-line px-4 py-3"><span><b>{drug}</b><br /><span className="text-xs text-muted">Débit prescrit</span></span><span className="flex items-center gap-2"><Btn sm v="secondary" onClick={() => setPse({ ...pse, [drug]: Math.max(0, +(v - step).toFixed(2)) })}>−</Btn><b className="w-28 text-center font-mono">{String(v).replace(".", ",")} {unit}</b><Btn sm v="secondary" onClick={() => { setPse({ ...pse, [drug]: +(v + step).toFixed(2) }); toast(`${drug} : débit modifié, infirmier prévenu`); }}>+</Btn></span></li>; })}</ul>}
            {tab === "bilan" && <div className="grid gap-4 sm:grid-cols-2"><Panel title="Entrées (24 h)"><KV items={[["Perfusions", "2 400 ml"], ["Nutrition entérale", "1 200 ml"], ["Médicaments IV", "350 ml"], ["Transfusion", "300 ml"], ["Total", <b key="e">4 250 ml</b>]]} /></Panel><Panel title="Sorties (24 h)"><KV items={[["Diurèse", b.dialyse ? "240 ml" : "1 650 ml"], ["Ultrafiltration", b.dialyse ? "2 000 ml" : "—"], ["Drains", "180 ml"], ["Pertes insensibles", "800 ml"], ["Bilan", <b key="b" className="text-info">+ {b.dialyse ? 1030 : 1620} ml</b>]]} /></Panel></div>}
            {tab === "scores" && <div className="grid gap-4 sm:grid-cols-2"><Panel title="Score de Glasgow">{(Object.keys(GCS) as (keyof typeof GCS)[]).map((k) => <Field key={k} label={k === "yeux" ? "Ouverture des yeux" : k === "verbal" ? "Réponse verbale" : "Réponse motrice"}><Select value={gcs[k]} onChange={(e) => setGcs({ ...gcs, [k]: e.target.value })}>{GCS[k].map(([v, l]) => <option key={v} value={v}>{v} — {l}</option>)}</Select></Field>)}<div className="mt-3 rounded-xl bg-primary-soft p-3 text-center"><span className="text-sm">Glasgow = </span><b className="text-2xl text-primary">{Number(gcs.yeux) + Number(gcs.verbal) + Number(gcs.moteur)}</b><span className="text-sm"> / 15</span></div></Panel><Panel title="Autres scores calculés"><KV items={[["SOFA", `${b.sofa} (défaillance multiviscérale si ≥ 10)`], ["IGS II", `${32 + b.sofa * 3}`], ["Risque d'escarre (Braden)", "12 — risque élevé"], ["Sédation (RASS)", b.vent ? "−3" : "0"]]} /></Panel></div>}
          </div>
        </>}
      </Drawer>
    </>
  );
}

/* ================================================================ Banque de sang */
type Grp = "O-" | "O+" | "A-" | "A+" | "B-" | "B+" | "AB-" | "AB+";
const GROUPS: Grp[] = ["O+", "A+", "B+", "AB+", "O-", "A-", "B-", "AB-"];
const compatible = (donor: Grp, rec: Grp) => { const ag = (g: Grp) => g.replace(/[+-]/, "") === "O" ? "" : g.replace(/[+-]/, ""); const okAbo = [...ag(donor)].every((c) => ag(rec).includes(c)); const okRh = donor.endsWith("-") || rec.endsWith("+"); return okAbo && okRh; };
type Bag = { id: string; group: Grp; product: string; days: number; life: number; status: string };
const BAGS: Bag[] = (() => { const r = rng(11); const dist: Grp[] = ["O+", "O+", "O+", "O+", "A+", "A+", "A+", "B+", "B+", "B+", "AB+", "O-", "A-", "B-"]; return Array.from({ length: 64 }, (_, i) => { const product = i % 5 === 0 ? "Plasma frais congelé" : i % 9 === 0 ? "Plaquettes" : "Concentré de globules rouges"; const life = product.startsWith("Plasma") ? 365 : product === "Plaquettes" ? 5 : 42; return { id: `P26-${String(48100 + i)}`, group: pick(dist, r), product, days: int(1, life - 1, r), life, status: "Disponible" }; }); })();
type BReq = { id: string; patient: string; group: Grp; product: string; qty: number; urgence: string; service: string; status: string; bags: string[] };

export function BanqueSang() {
  const { toast } = useDemo();
  const [tab, setTab] = useState("stock");
  const [bags, setBags] = useState<Bag[]>(BAGS);
  const [reqs, setReqs] = useState<BReq[]>([
    { id: "TS-883", patient: "Aminata DIOP (médecine)", group: "O+", product: "Concentré de globules rouges", qty: 1, urgence: "Programmée", service: "Médecine interne", status: "Demandée", bags: [] },
    { id: "TS-884", patient: "Awa FALL (réanimation)", group: "O+", product: "Concentré de globules rouges", qty: 2, urgence: "Vitale", service: "Réanimation", status: "Demandée", bags: [] },
    { id: "TS-885", patient: "Omar DIENG (réanimation)", group: "A-", product: "Concentré de globules rouges", qty: 2, urgence: "Urgente", service: "Réanimation", status: "Demandée", bags: [] },
    { id: "TS-879", patient: "Fatou NDIAYE (pédiatrie)", group: "B+", product: "Concentré de globules rouges", qty: 1, urgence: "Urgente", service: "Pédiatrie", status: "Transfusée", bags: ["P26-48003"] },
  ]);
  const [sel, setSel] = useState<string | null>(null);
  const [pick2, setPick2] = useState<string[]>([]);
  const [ultime, setUltime] = useState(0);
  const rq = reqs.find((x) => x.id === sel);
  const avail = bags.filter((x) => x.status === "Disponible");
  const cand = rq ? avail.filter((x) => x.product === rq.product && compatible(x.group, rq.group)).sort((a, b) => (b.days / b.life) - (a.days / a.life) || Number(b.group === rq.group) - Number(a.group === rq.group)) : [];
  const soon = avail.filter((x) => x.life - x.days <= 5);
  return (
    <>
      <ModuleHead id="banque-sang" />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-5">
        <Kpi label="Poches disponibles" value={avail.length} />
        <Kpi label="O négatif" value={avail.filter((x) => x.group === "O-").length} tone={avail.filter((x) => x.group === "O-").length < 8 ? "danger" : "ok"} hint="donneur universel" />
        <Kpi label="Péremption sous 5 jours" value={soon.length} tone="warn" />
        <Kpi label="Demandes en attente" value={reqs.filter((x) => x.status === "Demandée").length} tone="warn" />
        <Kpi label="Incidents transfusionnels" value="0" hint="ce trimestre" tone="ok" />
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "stock", label: "Stock par groupe" }, { id: "demandes", label: "Demandes", count: reqs.length }, { id: "ultime", label: "Contrôle ultime au lit" }, { id: "hemovigilance", label: "Hémovigilance" }, { id: "compat", label: "Tableau de compatibilité" }]} />
      <div className="mt-5">
        {tab === "stock" && <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
          <Panel title="Concentrés de globules rouges disponibles"><div className="grid grid-cols-4 gap-3">{GROUPS.map((g) => { const n = avail.filter((x) => x.group === g && x.product.startsWith("Concentré")).length; return <div key={g} className={cx("rounded-xl border-2 p-3 text-center", n < 3 ? "border-danger bg-danger-soft" : n < 8 ? "border-warn bg-warn-soft" : "border-ok/40 bg-ok-soft")}><div className="text-2xl font-black">{g}</div><div className="text-3xl font-black">{n}</div><div className="text-xs text-muted">poches</div></div>; })}</div><div className="mt-4"><HBars items={[{ label: "Plasma frais congelé", value: avail.filter((x) => x.product.startsWith("Plasma")).length }, { label: "Plaquettes", value: avail.filter((x) => x.product === "Plaquettes").length }]} /></div></Panel>
          <Panel title="À utiliser en priorité (péremption proche)" pad={false}><ul className="divide-y divide-line">{soon.slice(0, 8).map((x) => <li key={x.id} className="flex items-center justify-between px-4 py-2 text-sm"><span><b>{x.group}</b> · {x.product}<br /><span className="font-mono text-xs text-muted">{x.id}</span></span><Badge tone="warn">J-{x.life - x.days}</Badge></li>)}{soon.length === 0 && <li className="px-4 py-3 text-sm text-muted">Aucune.</li>}</ul><div className="border-t border-line p-4"><Btn sm v="soft" onClick={() => toast("Commande envoyée au Centre national de transfusion sanguine : 10 O−, 10 O+")}>Commander au CNTS</Btn></div></Panel>
        </div>}
        {tab === "demandes" && <Panel pad={false}><Table rows={reqs} onRow={(x) => { setSel(x.id); setPick2([]); }} cols={[{ key: "id", label: "N°", render: (x) => <b>{x.id}</b> }, { key: "patient", label: "Patient" }, { key: "group", label: "Groupe", render: (x) => <Badge tone="danger">{x.group}</Badge> }, { key: "product", label: "Produit" }, { key: "qty", label: "Qté", align: "right" }, { key: "urgence", label: "Urgence", render: (x) => <Badge tone={x.urgence === "Vitale" ? "danger" : x.urgence === "Urgente" ? "warn" : "neutral"}>{x.urgence}</Badge> }, { key: "status", label: "Statut", render: (x) => <Status s={x.status} /> }]} /></Panel>}
        {tab === "ultime" && <Panel title="Contrôle ultime pré-transfusionnel" sub="Obligatoire au lit du patient, juste avant de poser la poche">
          <ol className="grid gap-3 md:grid-cols-4">{["Scanner le bracelet du patient", "Scanner la poche", "Test de groupe au lit (carte de contrôle)", "Concordance et autorisation"].map((s2, k) => <li key={s2} className={cx("rounded-xl border p-4 text-sm", ultime > k ? "border-ok/40 bg-ok-soft" : ultime === k ? "border-primary bg-primary-soft" : "border-line")}><b>{k + 1}. {s2}</b>{ultime > k && <div className="mt-1 text-ok">{["✓ Awa FALL — O+", "✓ P26-48117 — O+ — CGR", "✓ Agglutination anti-A − / anti-B − : groupe O", "✓ Compatible : transfusion autorisée"][k]}</div>}</li>)}</ol>
          <div className="mt-4 flex gap-2">{ultime < 4 ? <Btn onClick={() => setUltime(ultime + 1)}>{["Scanner le bracelet", "Scanner la poche", "Lire la carte de contrôle", "Valider"][ultime]}</Btn> : <Btn v="secondary" onClick={() => setUltime(0)}>Recommencer</Btn>}{ultime === 4 && <span className="self-center text-sm font-semibold text-ok">Heure de pose, opérateur et surveillance enregistrés.</span>}</div>
        </Panel>}
        {tab === "hemovigilance" && <Panel pad={false} title="Déclarations d'hémovigilance"><Table rows={[{ id: "1", date: "02/11", type: "Réaction fébrile non hémolytique", grav: "Grade 1", patient: "Homme, 58 ans", statut: "Clôturé" }, { id: "2", date: "19/10", type: "Urticaire", grav: "Grade 1", patient: "Femme, 34 ans", statut: "Clôturé" }, { id: "3", date: "28/09", type: "Erreur de prélèvement détectée (tube mal identifié)", grav: "Incident évité", patient: "—", statut: "Clôturé" }]} cols={[{ key: "date", label: "Date" }, { key: "type", label: "Événement" }, { key: "grav", label: "Gravité" }, { key: "patient", label: "Patient" }, { key: "statut", label: "Statut", render: (x) => <Status s={x.statut} /> }]} /></Panel>}
        {tab === "compat" && <Panel title="Compatibilité des globules rouges" sub="Ligne : groupe du receveur · colonne : groupe de la poche"><div className="overflow-x-auto"><table className="text-sm"><thead><tr><th className="p-2" />{GROUPS.map((g) => <th key={g} className="p-2">{g}</th>)}</tr></thead><tbody>{GROUPS.map((r2) => <tr key={r2}><th className="p-2 text-left">{r2}</th>{GROUPS.map((d) => <td key={d} className="p-1"><span className={cx("grid h-8 w-10 place-items-center rounded font-bold", compatible(d, r2) ? "bg-ok-soft text-ok" : "bg-danger-soft text-danger")}>{compatible(d, r2) ? "✓" : "✗"}</span></td>)}</tr>)}</tbody></table></div></Panel>}
      </div>
      <Drawer wide open={!!rq} onClose={() => setSel(null)} title={rq ? `Demande ${rq.id}` : ""} footer={rq && rq.status === "Demandée" ? <Btn disabled={pick2.length !== rq.qty} onClick={() => { setBags(bags.map((x) => (pick2.includes(x.id) ? { ...x, status: "Délivrée" } : x))); setReqs(reqs.map((x) => (x.id === rq.id ? { ...x, status: "Délivrée", bags: pick2 } : x))); toast(`${rq.qty} poche(s) délivrée(s) : traçabilité donneur → receveur enregistrée`); }}>Délivrer {pick2.length} / {rq.qty} poche(s)</Btn> : rq?.status === "Délivrée" ? <Btn onClick={() => { setReqs(reqs.map((x) => (x.id === rq.id ? { ...x, status: "Transfusée" } : x))); toast("Transfusion tracée"); }}>Confirmer la transfusion</Btn> : undefined}>
        {rq && <>
          <KV items={[["Patient", rq.patient], ["Groupe du receveur", <Badge key="g" tone="danger">{rq.group}</Badge>], ["Produit", `${rq.qty} × ${rq.product}`], ["Urgence", rq.urgence], ["Statut", <Status key="s" s={rq.status} />]]} />
          {rq.status === "Demandée" && <><h4 className="mb-2 mt-5 font-bold">Poches compatibles proposées</h4><p className="mb-2 text-xs text-muted">Triées pour utiliser d&apos;abord les poches qui périment le plus tôt, puis le groupe identique.</p><ul className="flex flex-col gap-1.5">{cand.slice(0, 8).map((x) => <li key={x.id}><label className={cx("flex cursor-pointer items-center justify-between rounded-lg border px-3 py-2 text-sm", pick2.includes(x.id) ? "border-primary bg-primary-soft" : "border-line")}><span><input type="checkbox" className="mr-2" checked={pick2.includes(x.id)} onChange={() => setPick2(pick2.includes(x.id) ? pick2.filter((y) => y !== x.id) : pick2.length < rq.qty ? [...pick2, x.id] : pick2)} /><b>{x.group}</b> · <span className="font-mono text-xs">{x.id}</span></span><span className="flex items-center gap-2"><Badge tone="ok">Compatible</Badge><span className="text-xs text-muted">périme dans {x.life - x.days} j</span></span></label></li>)}{cand.length === 0 && <li className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">Aucune poche compatible : commande urgente au CNTS.</li>}</ul></>}
          {rq.bags.length > 0 && <p className="mt-4 text-sm">Poches : <span className="font-mono">{rq.bags.join(", ")}</span></p>}
        </>}
      </Drawer>
    </>
  );
}

/* ================================================================ Biomédical */
type Equip = { id: string; name: string; brand: string; service: string; crit: string; year: number; value: number; contract: string; status: string; lastPM: string; nextPM: number; uptime: number; cost: number };
const EQUIPS: Equip[] = (() => { const r = rng(21); const list: [string, string, string, string, number][] = [["Scanner 64 barrettes", "Siemens", "Imagerie", "Critique", 380], ["IRM 1,5 T", "GE", "Imagerie", "Critique", 620], ["Échographe", "Mindray", "Maternité", "Haute", 28], ["Respirateur de réanimation", "Dräger", "Réanimation", "Critique", 22], ["Moniteur multiparamètre", "Philips", "Réanimation", "Haute", 6], ["Générateur de dialyse", "Fresenius", "Néphrologie", "Critique", 18], ["Autoclave", "Matachana", "Stérilisation", "Critique", 45], ["Table d'opération", "Maquet", "Bloc", "Haute", 25], ["Bistouri électrique", "Valleylab", "Bloc", "Haute", 9], ["Automate de biochimie", "Roche", "Laboratoire", "Critique", 85], ["Automate d'hématologie", "Sysmex", "Laboratoire", "Critique", 40], ["Couveuse", "Atom", "Néonatologie", "Critique", 12], ["Pousse-seringue", "B. Braun", "Réanimation", "Haute", 1.5], ["Défibrillateur", "Zoll", "Urgences", "Critique", 7], ["Concentrateur d'oxygène", "Philips", "Médecine", "Moyenne", 1.2], ["Électrocardiographe", "Schiller", "Cardiologie", "Moyenne", 4], ["Radiographie mobile", "Fujifilm", "Urgences", "Haute", 55], ["Groupe électrogène 500 kVA", "Caterpillar", "Technique", "Critique", 90]];
  const out: Equip[] = []; let n = 1;
  for (const [name, brand, service, crit, val] of list) { const c = val < 10 ? int(2, 4, r) : 1; for (let k = 0; k < c; k++) { const st = pick(["En service", "En service", "En service", "En service", "En service", "En panne", "En maintenance"], r); out.push({ id: `EQ-${String(n++).padStart(4, "0")}`, name: c > 1 ? `${name} n° ${k + 1}` : name, brand, service, crit, year: int(2012, 2025, r), value: val * 1e6, contract: val > 20 ? pick(["Contrat tous risques", "Contrat préventif"], r) : "Sans contrat", status: st, lastPM: `${int(1, 28, r)}/${pick(["08", "09", "10"], r)}/2026`, nextPM: int(1, 30, r), uptime: st === "En service" ? int(93, 99, r) : int(78, 91, r), cost: Math.round(val * 1e6 * (0.03 + r() * 0.07)) }); } }
  return out; })();
export function Biomedical() {
  const { toast } = useDemo();
  const [eq, setEq] = useState(EQUIPS);
  const [tab, setTab] = useState("inventaire");
  const [sel, setSel] = useState<string | null>(null);
  const [done, setDone] = useState<string[]>([]);
  const e = eq.find((x) => x.id === sel);
  const crit = eq.filter((x) => x.crit === "Critique");
  const dispo = Math.round((crit.filter((x) => x.status === "En service").length / crit.length) * 100);
  return (
    <>
      <ModuleHead id="biomedical" />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-5">
        <Kpi label="Équipements suivis" value={eq.length} hint={`valeur ${(eq.reduce((a, x) => a + x.value, 0) / 1e9).toFixed(2).replace(".", ",")} Md FCFA`} />
        <Kpi label="Disponibilité des équipements critiques" value={`${dispo} %`} tone={dispo >= 90 ? "ok" : "warn"} />
        <Kpi label="En panne" value={eq.filter((x) => x.status === "En panne").length} tone="danger" />
        <Kpi label="Maintenances préventives ce mois" value={`${done.length + 9} / ${eq.filter((x) => x.contract !== "Sans contrat").length}`} />
        <Kpi label="Âge moyen du parc" value={`${(2026 - eq.reduce((a, x) => a + x.year, 0) / eq.length).toFixed(1).replace(".", ",")} ans`} />
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "inventaire", label: "Inventaire", count: eq.length }, { id: "pannes", label: "Pannes en cours", count: eq.filter((x) => x.status !== "En service").length }, { id: "preventif", label: "Maintenance préventive" }, { id: "indicateurs", label: "Indicateurs" }]} />
      <div className="mt-5">
        {tab === "inventaire" && <Panel pad={false}><Table rows={eq} onRow={(x) => setSel(x.id)} pageSize={12} search={(x) => `${x.id} ${x.name} ${x.brand} ${x.service}`} filters={[{ label: "Service", options: Array.from(new Set(eq.map((x) => x.service))), get: (x) => x.service }, { label: "Criticité", options: ["Critique", "Haute", "Moyenne"], get: (x) => x.crit }, { label: "État", options: ["En service", "En panne", "En maintenance"], get: (x) => x.status }]}
          cols={[{ key: "id", label: "N° d'inventaire", render: (x) => <span className="font-mono text-xs">{x.id}</span> }, { key: "name", label: "Équipement", render: (x) => <span><b>{x.name}</b><br /><span className="text-xs text-muted">{x.brand} · {x.year}</span></span> }, { key: "service", label: "Service" }, { key: "crit", label: "Criticité", render: (x) => <Badge tone={x.crit === "Critique" ? "danger" : x.crit === "Haute" ? "warn" : "neutral"}>{x.crit}</Badge> }, { key: "contract", label: "Contrat" }, { key: "uptime", label: "Disponibilité", render: (x) => `${x.uptime} %`, align: "right" }, { key: "status", label: "État", render: (x) => <Status s={x.status === "En service" ? "Disponible" : x.status} /> }]} /></Panel>}
        {tab === "pannes" && <Panel pad={false}><Table rows={eq.filter((x) => x.status !== "En service")} onRow={(x) => setSel(x.id)} cols={[{ key: "name", label: "Équipement", render: (x) => <b>{x.name}</b> }, { key: "service", label: "Service" }, { key: "crit", label: "Criticité", render: (x) => <Badge tone={x.crit === "Critique" ? "danger" : "warn"}>{x.crit}</Badge> }, { key: "status", label: "État", render: (x) => <Status s={x.status} /> }, { key: "a", label: "", render: (x) => <Btn sm onClick={(ev) => { ev.stopPropagation(); setEq(eq.map((y) => (y.id === x.id ? { ...y, status: "En service", uptime: 97 } : y))); toast(`${x.name} remis en service : intervention et pièces tracées`); }}>Remettre en service</Btn> }]} empty="Aucune panne en cours." /></Panel>}
        {tab === "preventif" && <Panel title="Calendrier de maintenance préventive — novembre 2026" sub="Cliquez sur une intervention pour la marquer faite">
          <div className="grid grid-cols-7 gap-1.5 text-xs">{["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"].map((d) => <div key={d} className="text-center font-bold text-muted">{d}</div>)}{Array.from({ length: 6 }).map((_, k) => <div key={`v${k}`} />)}{Array.from({ length: 30 }, (_, k) => k + 1).map((day) => { const list = eq.filter((x) => x.contract !== "Sans contrat" && x.nextPM === day); return <div key={day} className={cx("min-h-20 rounded-lg border p-1", day === 15 ? "border-primary" : "border-line")}><div className="font-bold">{day}</div>{list.map((x) => <button key={x.id} onClick={() => { setDone(done.includes(x.id) ? done : [...done, x.id]); toast(`Maintenance préventive faite : ${x.name}`); }} className={cx("mt-0.5 block w-full truncate rounded px-1 text-left text-[10px]", done.includes(x.id) || day < 15 ? "bg-ok-soft text-ok" : "bg-info-soft text-info")}>{x.name}</button>)}</div>; })}</div>
        </Panel>}
        {tab === "indicateurs" && <div className="grid gap-6 xl:grid-cols-2"><Panel title="Disponibilité des équipements critiques (%)"><HBars items={crit.slice(0, 10).map((x) => ({ label: x.name, value: x.uptime, tone: x.uptime < 90 ? "danger" as const : undefined }))} unit=" %" max={100} /></Panel><Panel title="Coût de maintenance par service (M FCFA / an)"><HBars items={Array.from(new Set(eq.map((x) => x.service))).map((s) => ({ label: s, value: Math.round(eq.filter((x) => x.service === s).reduce((a, x) => a + x.cost, 0) / 1e6) })).sort((a, b) => b.value - a.value)} unit=" M" /></Panel></div>}
      </div>
      <Drawer open={!!e} onClose={() => setSel(null)} title={e?.name ?? ""} footer={e && <Btn v="secondary" onClick={() => { setEq(eq.map((y) => (y.id === e.id ? { ...y, status: "En panne" } : y))); toast("Panne signalée : technicien de garde prévenu"); setSel(null); }}>Signaler une panne</Btn>}>
        {e && <><KV items={[["N° d'inventaire", e.id], ["Marque", e.brand], ["Service", e.service], ["Mise en service", String(e.year)], ["Valeur d'achat", fcfa(e.value)], ["Contrat", e.contract], ["Dernière maintenance", e.lastPM], ["Prochaine maintenance", `${e.nextPM}/11/2026`], ["Coût de maintenance annuel", fcfa(e.cost)], ["Disponibilité", `${e.uptime} %`]]} />
          <h4 className="mb-2 mt-5 font-bold">Historique</h4><ol className="relative ml-2 border-l-2 border-line">{[["12/10/2026", "Maintenance préventive — conforme"], ["03/08/2026", "Panne : remplacement d'une carte d'alimentation"], ["15/04/2026", "Contrôle qualité réglementaire"], [`${e.year}`, "Mise en service et formation des utilisateurs"]].map(([d, w]) => <li key={d} className="mb-3 ml-4 text-sm"><span className="absolute -left-[6px] mt-1.5 h-2.5 w-2.5 rounded-full bg-primary" /><div className="text-xs text-muted">{d}</div>{w}</li>)}</ol>
          <div className="mt-4 rounded-xl bg-bg p-3 text-xs text-muted">Une étiquette QR est collée sur l&apos;appareil : en la scannant, n&apos;importe quel soignant signale une panne.</div></>}
      </Drawer>
    </>
  );
}

/* ================================================================ Achats */
type DA = { id: string; objet: string; ligne: string; montant: number; fournisseur: string; statut: string; recu: number; facture: number };
const FLOW = ["Demande", "Validée", "Commandée", "Livrée", "Mandatée"];
export function Achats() {
  const { toast } = useDemo();
  const [tab, setTab] = useState("circuit");
  const [das, setDas] = useState<DA[]>([
    { id: "DA-0412", objet: "Médicaments essentiels (lot de novembre)", ligne: BUDGET[1].title, montant: 42_000_000, fournisseur: "SEN-PNA", statut: "Livrée", recu: 42_000_000, facture: 42_000_000 },
    { id: "DA-0413", objet: "Réactifs de biochimie", ligne: BUDGET[1].title, montant: 11_400_000, fournisseur: "Laborex Sénégal", statut: "Commandée", recu: 0, facture: 0 },
    { id: "DA-0414", objet: "Gants et seringues", ligne: BUDGET[1].title, montant: 6_800_000, fournisseur: "Medisen", statut: "Validée", recu: 0, facture: 0 },
    { id: "DA-0415", objet: "Pièces pour le scanner", ligne: BUDGET[3].title, montant: 18_500_000, fournisseur: "Siemens Healthineers", statut: "Demande", recu: 0, facture: 0 },
    { id: "DA-0409", objet: "Oxygène médical", ligne: BUDGET[2].title, montant: 9_700_000, fournisseur: "Air Liquide Sénégal", statut: "Livrée", recu: 8_900_000, facture: 9_700_000 },
    { id: "DA-0405", objet: "Linge hospitalier", ligne: BUDGET[2].title, montant: 4_200_000, fournisseur: "Textile Sahel", statut: "Mandatée", recu: 4_200_000, facture: 4_200_000 },
  ]);
  const [sel, setSel] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ objet: "", ligne: BUDGET[1].title, montant: 5_000_000, fournisseur: "Medisen" });
  const d = das.find((x) => x.id === sel);
  const dispo = (ligne: string) => { const b = BUDGET.find((x) => x.title === ligne)!; return (b.voted - b.engaged) * 1e6 - das.filter((x) => x.ligne === ligne && x.statut !== "Demande" && !x.id.startsWith("DA-04") ).reduce((a, x) => a + x.montant, 0); };
  const next = (x: DA) => FLOW[FLOW.indexOf(x.statut) + 1];
  const go = (x: DA) => { const n = next(x); if (!n) return; if (n === "Validée" && x.montant > dispo(x.ligne)) { toast("Crédits insuffisants sur la ligne budgétaire : engagement refusé", "danger"); return; } if (n === "Mandatée" && x.recu !== x.facture) { toast("Rapprochement impossible : la quantité reçue ne correspond pas à la facture", "warn"); return; } setDas(das.map((y) => (y.id === x.id ? { ...y, statut: n, recu: n === "Livrée" ? y.montant : y.recu, facture: n === "Livrée" ? y.montant : y.facture } : y))); toast(n === "Validée" ? "Disponibilité budgétaire vérifiée : crédits engagés" : n === "Commandée" ? "Bon de commande envoyé au fournisseur" : n === "Livrée" ? "Réception enregistrée, stock mis à jour" : "Mandat émis vers l'agent comptable"); };
  return (
    <>
      <ModuleHead id="achats" actions={<Btn onClick={() => setOpen(true)}>+ Demande d&apos;achat</Btn>} />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi label="Demandes en cours" value={das.filter((x) => x.statut !== "Mandatée").length} />
        <Kpi label="Montant engagé" value={fcfa(das.filter((x) => x.statut !== "Demande").reduce((a, x) => a + x.montant, 0))} />
        <Kpi label="Écarts de rapprochement" value={das.filter((x) => x.statut === "Livrée" && x.recu !== x.facture).length} tone="warn" />
        <Kpi label="Délai moyen demande → livraison" value="12 jours" delta="−9 jours" tone="ok" />
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "circuit", label: "Circuit des achats", count: das.length }, { id: "rappro", label: "Rapprochement commande · réception · facture" }, { id: "fournisseurs", label: "Fournisseurs" }, { id: "marches", label: "Plan de passation des marchés" }]} />
      <div className="mt-5">
        {tab === "circuit" && <Panel pad={false}><Table rows={das} onRow={(x) => setSel(x.id)} cols={[{ key: "id", label: "N°", render: (x) => <b>{x.id}</b> }, { key: "objet", label: "Objet" }, { key: "fournisseur", label: "Fournisseur" }, { key: "montant", label: "Montant", render: (x) => fcfa(x.montant), align: "right" }, { key: "statut", label: "Étape", render: (x) => <div className="flex gap-0.5">{FLOW.map((s, k) => <span key={s} title={s} className={cx("h-2 w-6 rounded-full", FLOW.indexOf(x.statut) >= k ? "bg-primary" : "bg-line")} />)}<span className="ml-2 text-xs font-semibold">{x.statut}</span></div> }, { key: "a", label: "", render: (x) => next(x) ? <Btn sm v="soft" onClick={(e) => { e.stopPropagation(); go(x); }}>→ {next(x)}</Btn> : null }]} /></Panel>}
        {tab === "rappro" && <Panel pad={false} title="Rapprochement à trois niveaux avant paiement"><Table rows={das.filter((x) => x.statut === "Livrée" || x.statut === "Mandatée")} cols={[{ key: "id", label: "Commande", render: (x) => <b>{x.id}</b> }, { key: "fournisseur", label: "Fournisseur" }, { key: "montant", label: "Commandé", render: (x) => fcfa(x.montant), align: "right" }, { key: "recu", label: "Reçu", render: (x) => fcfa(x.recu), align: "right" }, { key: "facture", label: "Facturé", render: (x) => fcfa(x.facture), align: "right" }, { key: "ok", label: "Contrôle", render: (x) => x.recu === x.facture && x.facture === x.montant ? <Badge tone="ok">✓ concordant</Badge> : <Badge tone="danger">écart {fcfa(x.facture - x.recu)}</Badge> }]} /></Panel>}
        {tab === "fournisseurs" && <Panel pad={false}><Table rows={[["SEN-PNA", "Médicaments", "96 %", "98 %", "4,6"], ["Laborex Sénégal", "Réactifs", "88 %", "97 %", "4,2"], ["Medisen", "Consommables", "91 %", "95 %", "4,1"], ["Air Liquide Sénégal", "Gaz médicaux", "82 %", "92 %", "3,7"], ["Siemens Healthineers", "Pièces biomédicales", "74 %", "100 %", "3,9"], ["Textile Sahel", "Linge", "95 %", "90 %", "4,0"]].map((r, i) => ({ id: String(i), n: r[0], cat: r[1], delai: r[2], conf: r[3], note: r[4] }))} cols={[{ key: "n", label: "Fournisseur", render: (x) => <b>{x.n}</b> }, { key: "cat", label: "Catégorie" }, { key: "delai", label: "Livraisons à l'heure", align: "right" }, { key: "conf", label: "Livraisons conformes", align: "right" }, { key: "note", label: "Note / 5", render: (x) => <b>{x.note}</b>, align: "right" }]} /></Panel>}
        {tab === "marches" && <Panel pad={false} title="Plan de passation 2026" sub="Procédures choisies selon les seuils du code des marchés publics"><Table rows={[["Médicaments et consommables", "1 320 M", "Achat auprès de la PNA", "Réalisé"], ["Réactifs de laboratoire", "210 M", "Appel d'offres ouvert", "Réalisé"], ["Maintenance du scanner et de l'IRM", "95 M", "Entente directe (constructeur)", "En cours"], ["Restauration des patients", "180 M", "Appel d'offres ouvert", "En cours"], ["Travaux de climatisation du bloc", "64 M", "Demande de renseignements et de prix", "Planifiée"]].map((r, i) => ({ id: String(i), objet: r[0], montant: r[1], proc: r[2], st: r[3] }))} cols={[{ key: "objet", label: "Objet", render: (x) => <b>{x.objet}</b> }, { key: "montant", label: "Montant estimé", align: "right" }, { key: "proc", label: "Procédure" }, { key: "st", label: "État", render: (x) => <Status s={x.st === "Réalisé" ? "Terminé" : x.st} /> }]} /></Panel>}
      </div>
      <Drawer open={!!d} onClose={() => setSel(null)} title={d ? `${d.id} — ${d.objet}` : ""} footer={d && next(d) && <Btn onClick={() => go(d)}>Passer à « {next(d)} »</Btn>}>
        {d && <><KV items={[["Fournisseur", d.fournisseur], ["Montant", fcfa(d.montant)], ["Ligne budgétaire", d.ligne], ["Crédits disponibles sur la ligne", fcfa(Math.max(0, dispo(d.ligne)))], ["Étape", <Status key="s" s={d.statut} />]]} /><div className="mt-5 flex flex-wrap items-center gap-1 text-xs">{FLOW.map((s, i) => <span key={s} className="flex items-center gap-1"><span className={cx("rounded-full px-2.5 py-1 font-semibold", FLOW.indexOf(d.statut) >= i ? "bg-primary text-white" : "bg-bg text-muted")}>{s}</span>{i < FLOW.length - 1 && <span className="text-muted">→</span>}</span>)}</div></>}
      </Drawer>
      <Modal open={open} onClose={() => setOpen(false)} title="Nouvelle demande d'achat" footer={<Btn disabled={!f.objet} onClick={() => { setDas([{ id: `DA-05${das.length}`, objet: f.objet, ligne: f.ligne, montant: f.montant, fournisseur: f.fournisseur, statut: "Demande", recu: 0, facture: 0 }, ...das]); setOpen(false); toast("Demande d'achat créée, en attente de validation"); }}>Créer</Btn>}>
        <div className="grid gap-3"><Field label="Objet"><Input value={f.objet} onChange={(e) => setF({ ...f, objet: e.target.value })} placeholder="Ex. : 2 000 boîtes de gants" /></Field><Field label="Ligne budgétaire"><Select value={f.ligne} onChange={(e) => setF({ ...f, ligne: e.target.value })}>{BUDGET.map((b) => <option key={b.title}>{b.title}</option>)}</Select></Field><div className="grid grid-cols-2 gap-3"><Field label="Montant (FCFA)"><Input type="number" value={f.montant} onChange={(e) => setF({ ...f, montant: Number(e.target.value) })} /></Field><Field label="Fournisseur"><Select value={f.fournisseur} onChange={(e) => setF({ ...f, fournisseur: e.target.value })}>{["SEN-PNA", "Laborex Sénégal", "Medisen", "Air Liquide Sénégal", "Siemens Healthineers"].map((x) => <option key={x}>{x}</option>)}</Select></Field></div><p className={cx("rounded-lg px-3 py-2 text-sm", f.montant > dispo(f.ligne) ? "bg-danger-soft text-danger" : "bg-ok-soft text-ok")}>Crédits disponibles sur la ligne : {fcfa(Math.max(0, dispo(f.ligne)))}{f.montant > dispo(f.ligne) && " — la validation sera refusée"}</p></div>
      </Modal>
    </>
  );
}

/* ================================================================ Qualité */
type EI = { id: string; type: string; service: string; gravite: string; description: string; statut: string; causes: string[]; actions: { a: string; who: string; due: string; done: boolean }[] };
const EI_FLOW = ["Déclaré", "En analyse", "Actions définies", "Clôturé"];
export function Qualite() {
  const { toast } = useDemo();
  const [tab, setTab] = useState("ei");
  const [eis, setEis] = useState<EI[]>([
    { id: "EI-0146", type: "Identification", service: "Laboratoire", gravite: "Grave", description: "Tube mal étiqueté, détecté avant la validation du résultat", statut: "En analyse", causes: ["Étiquettes imprimées à l'avance", "Pic d'activité à 8 h"], actions: [] },
    { id: "EI-0144", type: "Médicament", service: "Médecine", gravite: "Modérée", description: "Dose de paracétamol administrée deux fois", statut: "Actions définies", causes: ["Plan d'administration papier", "Changement d'équipe"], actions: [{ a: "Généraliser le circuit du médicament au lit (code-barres)", who: "Pharmacie", due: "31/12", done: false }, { a: "Former l'équipe de nuit", who: "Cadre de santé", due: "30/11", done: true }] },
    { id: "EI-0145", type: "Chute", service: "Médecine", gravite: "Mineure", description: "Chute de lit la nuit, sans lésion", statut: "Déclaré", causes: [], actions: [] },
    { id: "EI-0147", type: "Matériel", service: "Bloc", gravite: "Modérée", description: "Bistouri électrique défaillant pendant l'intervention", statut: "Déclaré", causes: [], actions: [] },
    { id: "EI-0140", type: "Infection", service: "Maternité", gravite: "Modérée", description: "Infection de cicatrice de césarienne", statut: "Clôturé", causes: ["Antibioprophylaxie trop tardive"], actions: [{ a: "Check-list : antibioprophylaxie 30 min avant l'incision", who: "Bloc", due: "15/10", done: true }] },
  ]);
  const [sel, setSel] = useState<string | null>(null);
  const [cause, setCause] = useState("");
  const [act, setAct] = useState("");
  const [open, setOpen] = useState(false);
  const [nf, setNf] = useState({ type: "Médicament", service: "Urgences", gravite: "Mineure", description: "" });
  const e = eis.find((x) => x.id === sel);
  const up = (x: Partial<EI>) => setEis(eis.map((y) => (y.id === sel ? { ...y, ...x } : y)));
  const allActions = eis.flatMap((x) => x.actions.map((a, k) => ({ ...a, id: `${x.id}-${k}`, ei: x.id })));
  const IND = [["Check-list de sécurité au bloc remplie", 91, 100], ["Dossiers complets à la sortie", 88, 95], ["Douleur évaluée à l'admission", 82, 90], ["Hygiène des mains (observance)", 74, 80], ["Délai de remise du compte rendu de sortie < 8 j", 79, 90], ["Patients identifiés par bracelet", 97, 100]] as const;
  const CERT = [["Droits et place du patient", 84], ["Parcours de soins", 76], ["Prise en charge médicamenteuse", 71], ["Gestion des risques et vigilances", 68], ["Management et gouvernance", 80], ["Système d'information", 92]] as const;
  return (
    <>
      <ModuleHead id="qualite" actions={<Btn onClick={() => setOpen(true)}>+ Déclarer un événement</Btn>} />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-5">
        <Kpi label="Événements déclarés" value={eis.length + 59} hint="ce trimestre" />
        <Kpi label="En cours d'analyse" value={eis.filter((x) => x.statut === "En analyse" || x.statut === "Déclaré").length} tone="warn" />
        <Kpi label="Actions réalisées" value={`${Math.round((allActions.filter((a) => a.done).length / Math.max(1, allActions.length)) * 100)} %`} />
        <Kpi label="Satisfaction des patients" value="78 %" delta="+9 points" tone="ok" />
        <Kpi label="Préparation à la certification" value={`${Math.round(CERT.reduce((a, c) => a + c[1], 0) / CERT.length)} %`} />
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "ei", label: "Événements indésirables", count: eis.length }, { id: "actions", label: "Plan d'actions", count: allActions.length }, { id: "indicateurs", label: "Indicateurs" }, { id: "satisfaction", label: "Satisfaction" }, { id: "certification", label: "Certification" }]} />
      <div className="mt-5">
        {tab === "ei" && <Panel pad={false}><Table rows={eis} onRow={(x) => setSel(x.id)} filters={[{ label: "Statut", options: EI_FLOW, get: (x) => x.statut }, { label: "Gravité", options: ["Mineure", "Modérée", "Grave", "Critique"], get: (x) => x.gravite }]} cols={[{ key: "id", label: "N°", render: (x) => <b>{x.id}</b> }, { key: "type", label: "Type" }, { key: "service", label: "Service" }, { key: "gravite", label: "Gravité", render: (x) => <Badge tone={x.gravite === "Grave" || x.gravite === "Critique" ? "danger" : x.gravite === "Modérée" ? "warn" : "neutral"}>{x.gravite}</Badge> }, { key: "description", label: "Description" }, { key: "statut", label: "Statut", render: (x) => <Status s={x.statut} /> }]} /></Panel>}
        {tab === "actions" && <Panel pad={false}><Table rows={allActions} empty="Aucune action." cols={[{ key: "a", label: "Action", render: (x) => <b>{x.a}</b> }, { key: "ei", label: "Événement" }, { key: "who", label: "Responsable" }, { key: "due", label: "Échéance" }, { key: "done", label: "État", render: (x) => <button onClick={() => setEis(eis.map((y) => (y.id === x.ei ? { ...y, actions: y.actions.map((a, k) => (`${y.id}-${k}` === x.id ? { ...a, done: !a.done } : a)) } : y)))}><Badge tone={x.done ? "ok" : "warn"}>{x.done ? "✓ réalisée" : "à faire"}</Badge></button> }]} /></Panel>}
        {tab === "indicateurs" && <Panel title="Indicateurs de qualité et de sécurité des soins"><ul className="flex flex-col gap-4">{IND.map(([l, v, c]) => <li key={l}><div className="flex justify-between text-sm"><b>{l}</b><span className={v >= c ? "text-ok" : "text-warn"}>{v} % · cible {c} %</span></div><Progress value={v} tone={v >= c ? "ok" : "warn"} /></li>)}</ul></Panel>}
        {tab === "satisfaction" && <div className="grid gap-6 xl:grid-cols-2"><Panel title="Satisfaction par thème (% satisfaits)"><HBars items={[{ label: "Accueil", value: 81 }, { label: "Respect et dignité", value: 86 }, { label: "Information sur les soins", value: 72 }, { label: "Temps d'attente", value: 54, tone: "warn" }, { label: "Propreté", value: 77 }, { label: "Repas", value: 63 }, { label: "Coût et paiement", value: 69 }]} unit=" %" max={100} /></Panel><Panel title="Évolution (%)"><Bars values={[64, 66, 65, 68, 70, 71, 72, 74, 75, 76, 77, 78]} labels={MONTHS} highlightLast /><p className="mt-3 text-xs text-muted">Questionnaire envoyé par SMS après chaque sortie, en français et en wolof.</p></Panel></div>}
        {tab === "certification" && <Panel title="État de préparation par chapitre du référentiel"><ul className="flex flex-col gap-4">{CERT.map(([c, v]) => <li key={c}><div className="flex justify-between text-sm"><b>{c}</b><span>{v} %</span></div><Progress value={v} tone={v >= 80 ? "ok" : v >= 70 ? "warn" : "danger"} /></li>)}</ul></Panel>}
      </div>
      <Drawer wide open={!!e} onClose={() => setSel(null)} title={e ? `${e.id} — ${e.type}` : ""} footer={e && EI_FLOW[EI_FLOW.indexOf(e.statut) + 1] && <Btn onClick={() => { up({ statut: EI_FLOW[EI_FLOW.indexOf(e.statut) + 1] }); toast("Statut mis à jour"); }}>Passer à « {EI_FLOW[EI_FLOW.indexOf(e.statut) + 1]} »</Btn>}>
        {e && <>
          <KV items={[["Service", e.service], ["Gravité", e.gravite], ["Description", e.description], ["Statut", <Status key="s" s={e.statut} />], ["Déclarant", "Anonyme (déclaration non punitive)"]]} />
          <h4 className="mb-2 mt-5 font-bold">Analyse des causes</h4>
          <ul className="mb-2 flex flex-col gap-1.5 text-sm">{e.causes.map((c) => <li key={c} className="rounded-lg bg-warn-soft px-3 py-2 text-warn">• {c}</li>)}{!e.causes.length && <li className="text-muted">Aucune cause renseignée.</li>}</ul>
          <div className="flex gap-2"><Select value={cause} onChange={(x) => setCause(x.target.value)}><option value="">Ajouter une cause (méthode ALARM)…</option>{["Patient : état clinique", "Tâche : protocole absent ou inadapté", "Individu : compétence, fatigue", "Équipe : communication, transmission", "Environnement : charge de travail, locaux", "Organisation : effectifs, planning", "Matériel défaillant"].map((c) => <option key={c}>{c}</option>)}</Select><Btn disabled={!cause} onClick={() => { up({ causes: [...e.causes, cause] }); setCause(""); }}>Ajouter</Btn></div>
          <h4 className="mb-2 mt-5 font-bold">Plan d&apos;actions</h4>
          <ul className="mb-2 flex flex-col gap-1.5 text-sm">{e.actions.map((a, k) => <li key={k} className="flex justify-between rounded-lg border border-line px-3 py-2"><span>{a.a}<br /><span className="text-xs text-muted">{a.who} · {a.due}</span></span><Badge tone={a.done ? "ok" : "warn"}>{a.done ? "réalisée" : "à faire"}</Badge></li>)}</ul>
          <div className="flex gap-2"><Input value={act} onChange={(x) => setAct(x.target.value)} placeholder="Nouvelle action corrective…" /><Btn disabled={!act} onClick={() => { up({ actions: [...e.actions, { a: act, who: e.service, due: "31/12", done: false }] }); setAct(""); }}>Ajouter</Btn></div>
        </>}
      </Drawer>
      <Modal open={open} onClose={() => setOpen(false)} title="Déclarer un événement indésirable" footer={<Btn disabled={!nf.description} onClick={() => { setEis([{ id: `EI-0${148 + eis.length}`, ...nf, statut: "Déclaré", causes: [], actions: [] }, ...eis]); setOpen(false); toast("Déclaration anonyme transmise à la cellule qualité"); }}>Déclarer</Btn>}>
        <div className="grid gap-3"><div className="grid grid-cols-3 gap-3"><Field label="Type"><Select value={nf.type} onChange={(x) => setNf({ ...nf, type: x.target.value })}>{["Médicament", "Chute", "Identification", "Matériel", "Infection", "Autre"].map((x) => <option key={x}>{x}</option>)}</Select></Field><Field label="Service"><Select value={nf.service} onChange={(x) => setNf({ ...nf, service: x.target.value })}>{["Urgences", "Médecine", "Bloc", "Maternité", "Pédiatrie", "Laboratoire"].map((x) => <option key={x}>{x}</option>)}</Select></Field><Field label="Gravité"><Select value={nf.gravite} onChange={(x) => setNf({ ...nf, gravite: x.target.value })}>{["Mineure", "Modérée", "Grave", "Critique"].map((x) => <option key={x}>{x}</option>)}</Select></Field></div><Field label="Que s'est-il passé ?"><Textarea value={nf.description} onChange={(x) => setNf({ ...nf, description: x.target.value })} /></Field><p className="text-xs text-muted">La déclaration est anonyme et non punitive : elle sert à apprendre, pas à sanctionner.</p></div>
      </Modal>
    </>
  );
}
