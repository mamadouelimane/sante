"use client";
import Link from "next/link";
import { useState } from "react";
import { MONTHS, REGIONS, fullName, type Patient } from "../data";
import { ModuleHead } from "../shell";
import { fcfa, useDemo } from "../store";
import { Badge, Bars, Btn, Drawer, Field, HBars, Input, KV, Kpi, Panel, Progress, Select, Status, Table, Tabs, cx } from "../ui";
import { PatientBanner, PatientPicker } from "./common";
import { dateOf, printDoc } from "./finance";

const PAYER = "État — Plan Sésame";
const COST = [9.1, 8.7, 8.4, 8.9, 9.3, 9.6, 10.2, 10.8, 11.4, 11.1, 10.9, 11.2]; // M FCFA / mois
const cardNo = (p: Patient) => `SES-${p.ipp.slice(4).replace("-", "")}-${(p.age * 7) % 97}`;

export function SesameCard({ p }: { p: Patient }) {
  return (
    <div className="demo-doc mx-auto w-full max-w-md overflow-hidden rounded-2xl text-white shadow-xl" style={{ background: "linear-gradient(135deg,#0b6b55,#13866b 55%,#c9822b)" }}>
      <div className="flex items-center justify-between px-5 pt-4 text-[11px] uppercase tracking-widest text-white/80"><span>République du Sénégal</span><span>Agence de la CSU</span></div>
      <div className="flex gap-4 px-5 py-4">
        <div className="grid h-24 w-20 shrink-0 place-items-center rounded-lg bg-white/20 text-2xl font-black">{p.firstName[0]}{p.lastName[0]}</div>
        <div className="min-w-0">
          <div className="text-xl font-black">PLAN SÉSAME</div>
          <div className="text-xs text-white/80">Prise en charge des personnes de 60 ans et plus</div>
          <div className="mt-2 font-bold">{fullName(p)}</div>
          <div className="text-xs">Né(e) le {p.birth.split("-").reverse().join("/")} · {p.age} ans</div>
          <div className="text-xs">NIN {p.nin ?? "—"}</div>
        </div>
      </div>
      <div className="flex items-center justify-between bg-black/20 px-5 py-2 font-mono text-sm"><span>N° {cardNo(p)}</span><span className="text-xs">valable dans les structures publiques</span></div>
    </div>
  );
}

export function PlanSesame() {
  const { patients, invoices, patient, setCoverage, toast } = useDemo();
  const [tab, setTab] = useState("eligibilite");
  const [pid, setPid] = useState<string | null>(null);
  const [check, setCheck] = useState<null | { age: boolean; nin: boolean; other: string | null; ok: boolean }>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [batches, setBatches] = useState([
    { id: "SES-2026-10", periode: "Octobre 2026", n: 1184, montant: 10_900_000, statut: "Transmis", depuis: "8 jours" },
    { id: "SES-2026-09", periode: "Septembre 2026", n: 1231, montant: 11_100_000, statut: "Contrôlé", depuis: "38 jours" },
    { id: "SES-2026-08", periode: "Août 2026", n: 1262, montant: 11_400_000, statut: "Arriéré", depuis: "69 jours" },
    { id: "SES-2026-07", periode: "Juillet 2026", n: 1198, montant: 10_800_000, statut: "Arriéré", depuis: "99 jours" },
    { id: "SES-2026-06", periode: "Juin 2026", n: 1140, montant: 10_200_000, statut: "Payé", depuis: "—" },
    { id: "SES-2026-05", periode: "Mai 2026", n: 1102, montant: 9_600_000, statut: "Payé", depuis: "—" },
  ]);
  const benef = patients.filter((p) => p.coverage === "Plan Sésame");
  const seniors = patients.filter((p) => p.age >= 60);
  const prest = invoices.filter((i) => i.payer === PAYER && i.status !== "Annulée");
  const p = pid ? patient(pid) : undefined;
  const s = sel ? patient(sel) : undefined;
  const arrears = batches.filter((b) => b.statut === "Arriéré").reduce((a, b) => a + b.montant, 0);
  const verify = (x: Patient) => {
    const other = x.coverage === "IPM" || x.coverage === "Assurance privée" ? x.payer : null;
    setCheck({ age: x.age >= 60, nin: !!x.nin, other, ok: x.age >= 60 && !!x.nin });
  };
  return (
    <>
      <ModuleHead id="plan-sesame" />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-5">
        <Kpi label="Bénéficiaires suivis par l'hôpital" value={(4_812 + benef.length).toLocaleString("fr-FR")} hint={`dont ${benef.length} dans la démonstration`} />
        <Kpi label="Prestations ce mois-ci" value="1 206" delta="+4 %" />
        <Kpi label="Coût pris en charge ce mois-ci" value={`${COST[11].toString().replace(".", ",")} M FCFA`} spark={COST} />
        <Kpi label="Arriérés de remboursement" value={`${(arrears / 1e6).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} M FCFA`} tone="danger" hint="dus par l'État à l'hôpital" />
        <Kpi label="Dossiers complets à l'envoi" value="98 %" tone="ok" hint="contrôle automatique des pièces" />
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "eligibilite", label: "Éligibilité et carte" }, { id: "beneficiaires", label: "Bénéficiaires", count: benef.length }, { id: "prestations", label: "Prestations prises en charge", count: prest.length }, { id: "remboursements", label: "Remboursements de l'État", count: batches.length }, { id: "pilotage", label: "Pilotage" }]} />
      <div className="mt-5">
        {tab === "eligibilite" && <div className="grid gap-6 xl:grid-cols-2">
          <Panel title="Vérifier l'éligibilité d'un patient" sub="À l'accueil, en quelques secondes, avant tout soin">
            <PatientPicker onPick={(x) => { setPid(x.id); verify(x); }} placeholder="Nom, téléphone, IPP ou NIN…" />
            <div className="mt-2 flex flex-wrap gap-2 text-xs"><span className="text-muted">Exemples :</span>{[...seniors].sort((a, b) => Number(!!b.nin && b.coverage === "Plan Sésame") - Number(!!a.nin && a.coverage === "Plan Sésame")).slice(0, 3).map((x) => <button key={x.id} onClick={() => { setPid(x.id); verify(x); }} className="rounded-full border border-line px-2 py-0.5 hover:bg-bg">{fullName(x)} ({x.age} ans)</button>)}<button onClick={() => { const x = patients.find((y) => y.age >= 25 && y.age < 60)!; setPid(x.id); verify(x); }} className="rounded-full border border-line px-2 py-0.5 hover:bg-bg">un patient de moins de 60 ans</button></div>
            {p && check && <>
              <div className="mt-4"><PatientBanner p={p} compact /></div>
              <ul className="mt-4 flex flex-col gap-2 text-sm">
                <li className={cx("flex justify-between rounded-lg px-3 py-2", check.age ? "bg-ok-soft text-ok" : "bg-danger-soft text-danger")}><span>Âge : 60 ans ou plus</span><b>{check.age ? `✓ ${p.age} ans` : `✗ ${p.age} ans`}</b></li>
                <li className={cx("flex justify-between rounded-lg px-3 py-2", check.nin ? "bg-ok-soft text-ok" : "bg-warn-soft text-warn")}><span>Identité vérifiée (carte nationale, NIN)</span><b>{check.nin ? "✓ NIN rattaché" : "⚠ NIN à saisir"}</b></li>
                <li className={cx("flex justify-between rounded-lg px-3 py-2", check.other ? "bg-info-soft text-info" : "bg-bg")}><span>Autre couverture à facturer en premier</span><b>{check.other ?? "aucune"}</b></li>
              </ul>
              <div className={cx("mt-4 rounded-xl border p-4 text-sm", check.ok ? "border-ok/30 bg-ok-soft" : check.age ? "border-warn/40 bg-warn-soft" : "border-danger/30 bg-danger-soft")}>
                {check.ok ? <><b className="text-ok">Éligible au Plan Sésame.</b> {check.other ? `${check.other} est facturé d'abord ; le Plan Sésame prend en charge le reste.` : "Les soins sont pris en charge à 100 % dans la limite du panier de soins."}</> : check.age ? <><b className="text-warn">Éligible sous réserve :</b> saisir le NIN de la carte d&apos;identité pour finaliser.</> : <><b className="text-danger">Non éligible :</b> le patient a moins de 60 ans. Proposer l&apos;adhésion à une mutuelle CSU.</>}
              </div>
              {check.age && <div className="mt-4 flex flex-wrap gap-2">
                {p.coverage !== "Plan Sésame" && <Btn onClick={() => { setCoverage(p.id, "Plan Sésame", PAYER, 100); toast("Patient rattaché au Plan Sésame : prise en charge à 100 % dès la prochaine facture"); }}>Rattacher au Plan Sésame</Btn>}
                <Btn v="secondary" onClick={printDoc}>🖨 Imprimer la carte</Btn>
              </div>}
            </>}
          </Panel>
          <div className="flex flex-col gap-5">
            {p && check?.age ? <SesameCard p={p} /> : <Panel title="Carte Sésame"><p className="text-sm text-muted">Sélectionnez un patient de 60 ans ou plus pour afficher et imprimer sa carte.</p></Panel>}
            <Panel title="Ce que couvre le Plan Sésame dans l'hôpital"><div className="grid gap-2 text-sm sm:grid-cols-2">{[["Consultations générales et spécialisées", true], ["Hospitalisation", true], ["Examens de laboratoire et d'imagerie", true], ["Médicaments génériques de la liste nationale", true], ["Chirurgie programmée (cataracte, prostate…)", true], ["Médicaments hors liste, en rupture", false]].map(([l, ok]) => <div key={l as string} className={cx("rounded-lg px-3 py-2", ok ? "bg-ok-soft text-ok" : "bg-warn-soft text-warn")}>{ok ? "✓" : "⚠"} {l}{!ok && " : reste à charge signalé au patient"}</div>)}</div></Panel>
          </div>
        </div>}
        {tab === "beneficiaires" && <Panel pad={false}><Table rows={benef} onRow={(x) => setSel(x.id)} pageSize={12} search={(x) => `${x.firstName} ${x.lastName} ${x.nin ?? ""} ${x.phone}`} filters={[{ label: "Sexe", options: ["F", "M"], get: (x) => x.sex }, { label: "Région", options: [...REGIONS], get: (x) => x.region }]}
          cols={[{ key: "card", label: "N° de carte", render: (x) => <span className="font-mono text-xs">{cardNo(x)}</span> }, { key: "name", label: "Bénéficiaire", render: (x) => <b>{fullName(x)}</b>, value: (x) => x.lastName }, { key: "age", label: "Âge", render: (x) => `${x.age} ans`, align: "right", value: (x) => x.age }, { key: "region", label: "Région" }, { key: "cond", label: "Suivi", render: (x) => x.conditions.join(", ") || "—" }, { key: "n", label: "Passages", render: (x) => invoices.filter((i) => i.patientId === x.id).length, align: "right" }, { key: "m", label: "Pris en charge", render: (x) => fcfa(invoices.filter((i) => i.patientId === x.id && i.payer === PAYER).reduce((a, i) => a + i.covered, 0)), align: "right" }]} /></Panel>}
        {tab === "prestations" && <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
          <Panel pad={false} title="Factures prises en charge par le Plan Sésame" sub="Chaque prestation est justifiée : identité, ordonnance, facture"><Table rows={prest} pageSize={12} cols={[{ key: "number", label: "Facture", render: (i) => <b>{i.number}</b> }, { key: "date", label: "Date", render: (i) => dateOf(i.ago), value: (i) => -i.ago }, { key: "p", label: "Bénéficiaire", render: (i) => { const x = patient(i.patientId); return x ? `${fullName(x)} (${x.age} ans)` : ""; } }, { key: "kind", label: "Type" }, { key: "lines", label: "Prestations", render: (i) => i.lines.map((l) => l.label).join(", ") }, { key: "covered", label: "Pris en charge", render: (i) => fcfa(i.covered), align: "right" }, { key: "j", label: "Justificatifs", render: () => <Badge tone="ok">✓ complets</Badge> }]} empty="Aucune prestation." /></Panel>
          <div className="flex flex-col gap-5"><Panel title="Répartition du coût (%)"><HBars items={[{ label: "Hospitalisation", value: 41 }, { label: "Médicaments", value: 24 }, { label: "Examens", value: 17 }, { label: "Consultations", value: 11 }, { label: "Chirurgie", value: 7 }]} unit=" %" max={100} /></Panel>
            <Panel title="Faire facturer un bénéficiaire"><p className="text-sm text-muted">La facture applique automatiquement la prise en charge à 100 % et prépare la demande de remboursement.</p><Link href={`/demo/facturation?p=${benef[0]?.id ?? "p1"}`} className="mt-3 inline-block rounded-lg bg-primary px-3.5 py-2 text-sm font-semibold text-white">Créer une facture →</Link></Panel></div>
        </div>}
        {tab === "remboursements" && <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
          <Panel pad={false} title="Dossiers mensuels transmis à l'Agence de la CSU" actions={<Btn sm onClick={() => { if (batches.some((b) => b.id === "SES-2026-11")) return; setBatches([{ id: "SES-2026-11", periode: "Novembre 2026", n: 1206, montant: 11_200_000, statut: "Préparé", depuis: "—" }, ...batches]); toast("Dossier de novembre préparé : 1 206 prestations, pièces vérifiées, état récapitulatif généré"); }}>Préparer le dossier de novembre</Btn>}>
            <Table rows={batches} cols={[{ key: "id", label: "Dossier", render: (b) => <span className="font-mono text-xs">{b.id}</span> }, { key: "periode", label: "Période", render: (b) => <b>{b.periode}</b> }, { key: "n", label: "Prestations", render: (b) => b.n.toLocaleString("fr-FR"), align: "right" }, { key: "montant", label: "Montant", render: (b) => fcfa(b.montant), align: "right" }, { key: "statut", label: "Statut", render: (b) => <Status s={b.statut} /> }, { key: "depuis", label: "En attente depuis" }, { key: "a", label: "", render: (b) => b.statut === "Préparé" ? <Btn sm onClick={(e) => { e.stopPropagation(); setBatches(batches.map((x) => (x.id === b.id ? { ...x, statut: "Transmis", depuis: "0 jour" } : x))); toast("Dossier transmis électroniquement à l'Agence de la CSU"); }}>Transmettre</Btn> : b.statut === "Arriéré" ? <Btn sm v="soft" onClick={(e) => { e.stopPropagation(); toast("Lettre de relance générée pour la Direction des gratuités, avec l'état des arriérés"); }}>Relancer</Btn> : null }]} />
          </Panel>
          <Panel title="Contrôles avant transmission"><ul className="flex flex-col gap-2 text-sm">{["Âge vérifié sur la pièce d'identité", "Carte Sésame ou NIN enregistré", "Ordonnance jointe pour les médicaments", "Actes conformes au panier de soins", "Pas de double facturation avec une IPM", "Facture signée par le patient ou son accompagnant"].map((x) => <li key={x} className="flex gap-2 rounded-lg bg-ok-soft px-3 py-2 text-ok">✓ {x}</li>)}</ul></Panel>
        </div>}
        {tab === "pilotage" && <div className="grid gap-6 xl:grid-cols-2">
          <Panel title="Coût mensuel pris en charge (M FCFA)"><Bars values={COST} labels={MONTHS} highlightLast /></Panel>
          <Panel title="Principales raisons de recours"><HBars items={[{ label: "Hypertension artérielle", value: 31 }, { label: "Diabète", value: 19 }, { label: "Arthrose et douleurs", value: 14 }, { label: "Cataracte", value: 9 }, { label: "Adénome de la prostate", value: 7 }, { label: "Insuffisance cardiaque", value: 6 }]} unit=" %" max={100} /></Panel>
          <Panel title="Délais de remboursement de l'État"><KV items={[["Délai moyen observé", "74 jours"], ["Délai cible de la convention", "120 jours maximum"], ["Dossiers en arriéré", `${batches.filter((b) => b.statut === "Arriéré").length}`], ["Montant des arriérés", fcfa(arrears)]]} /><div className="mt-4"><Progress value={62} tone="warn" /><p className="mt-1 text-xs text-muted">62 % des montants de l&apos;année déjà remboursés.</p></div></Panel>
          <Panel title="Pour le Ministère"><ul className="flex flex-col gap-2 text-sm"><li className="rounded-xl bg-bg px-3 py-2">Coût réel par bénéficiaire et par pathologie, hôpital par hôpital</li><li className="rounded-xl bg-bg px-3 py-2">Suivi des arriérés de l&apos;État envers chaque structure</li><li className="rounded-xl bg-bg px-3 py-2">Détection des doubles prises en charge (IPM, mutuelle)</li><li className="rounded-xl bg-bg px-3 py-2">Données consolidées dans la vue nationale</li></ul></Panel>
        </div>}
      </div>
      <Drawer open={!!s} onClose={() => setSel(null)} title={s ? fullName(s) : ""}>
        {s && <><SesameCard p={s} /><div className="mt-5"><KV items={[["N° de carte", cardNo(s)], ["Âge", `${s.age} ans`], ["Région", s.region], ["Téléphone", s.phone], ["Suivi", s.conditions.join(", ") || "—"]]} /></div>
          <h4 className="mb-2 mt-5 font-bold">Prestations</h4>
          <ul className="divide-y divide-line rounded-xl border border-line text-sm">{invoices.filter((i) => i.patientId === s.id).map((i) => <li key={i.id} className="flex justify-between px-3 py-2"><span>{dateOf(i.ago)} · {i.lines[0]?.label}</span><b>{fcfa(i.covered)}</b></li>)}{!invoices.some((i) => i.patientId === s.id) && <li className="px-3 py-2 text-muted">Aucune prestation récente.</li>}</ul>
        </>}
      </Drawer>
    </>
  );
}
export const _s = [Field, Input, Select];
