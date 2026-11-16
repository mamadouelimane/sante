"use client";
import { useState } from "react";
import { DbActivite, DbComparaison, DbObjectifs } from "./deep7";
import { DbLive } from "./deep9";
import { DbRapport } from "./deep10";
import Link from "next/link";
import { MONTHS, SERIES, SERVICES } from "../data";
import { ModuleHead } from "../shell";
import { fcfa, useDemo } from "../store";
import { Badge, Bars, Donut, HBars, Kpi, Lines, Panel, Tabs } from "../ui";

function DashboardMain() {
  const { beds, er, labs, invoices, claims, stock, appointments, surgeries, labour, messages } = useDemo();
  const occ = beds.filter((b) => b.status === "Occupé").length;
  const occRate = Math.round((occ / beds.length) * 100);
  const cashToday = invoices.filter((i) => i.ago < 60 * 24).reduce((s, i) => s + i.paid, 0) + 2_845_000;
  const toRecover = claims.filter((c) => c.status !== "Payée").reduce((s, c) => s + c.amount, 0);
  const rejected = claims.filter((c) => c.status === "Rejetée").length;
  const low = stock.filter((s) => s.stock < s.min);
  const critical = labs.filter((l) => l.critical);
  const erWaiting = er.filter((e) => e.status === "Attente");

  const byService = SERVICES.map((s) => {
    const all = beds.filter((b) => b.service === s.id);
    const o = all.filter((b) => b.status === "Occupé").length;
    return { label: s.name, value: Math.round((o / all.length) * 100), tone: o / all.length > 0.9 ? ("danger" as const) : o / all.length > 0.8 ? ("warn" as const) : undefined };
  }).sort((a, b) => b.value - a.value);

  const alerts = [
    ...critical.map((l) => ({ tone: "danger" as const, text: `Résultat critique : ${l.critical}`, href: "/demo/laboratoire" })),
    ...low.slice(0, 3).map((s) => ({ tone: "warn" as const, text: `Stock bas : ${s.name} (${s.stock} restants)`, href: "/demo/stocks" })),
    ...(erWaiting.filter((e) => e.triage <= 2).length ? [{ tone: "danger" as const, text: `${erWaiting.filter((e) => e.triage <= 2).length} patient(s) très urgent(s) en attente aux urgences`, href: "/demo/urgences" }] : []),
    ...(rejected ? [{ tone: "warn" as const, text: `${rejected} facture(s) rejetée(s) par les payeurs à corriger`, href: "/demo/tiers-payant" }] : []),
    { tone: "warn" as const, text: "Pic saisonnier de paludisme : +38 % de cas en septembre", href: "/demo/rapports-nationaux" },
  ];

  return (
    <>
      
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi label="Occupation des lits" value={`${occRate} %`} delta={`${occ} / ${beds.length} lits`} hint="cible 85 %" tone={occRate > 85 ? "warn" : "ok"} spark={[78, 80, 79, 83, 84, 82, occRate]} />
        <Kpi label="Urgences en cours" value={er.filter((e) => e.status !== "Orienté").length} delta={`${erWaiting.length} en attente`} tone={erWaiting.length > 5 ? "danger" : "neutral"} spark={[22, 25, 19, 28, 31, 24, er.length]} />
        <Kpi label="Encaissé aujourd'hui" value={fcfa(cashToday)} delta="+6 % vs. moyenne" tone="ok" spark={SERIES.recettes.slice(-7)} />
        <Kpi label="À recouvrer (tiers payant)" value={fcfa(toRecover)} delta={`${rejected} rejet(s)`} tone={rejected ? "warn" : "ok"} />
        <Kpi label="Consultations du jour" value={appointments.filter((a) => a.status === "Vu").length + 214} delta={`${appointments.filter((a) => a.status === "Prévu").length} RDV à venir`} />
        <Kpi label="Interventions au bloc" value={surgeries.length} delta={`${surgeries.filter((s) => s.status === "Terminée").length} terminées`} />
        <Kpi label="Naissances (24 h)" value={labour.filter((l) => l.status !== "Travail").length + 9} delta={`${labour.filter((l) => l.status === "Travail").length} en travail`} />
        <Kpi label="Échanges nationaux" value={messages.length + 1240} delta={messages.some((m) => m.status === "En attente") ? "file d'attente active" : "tout est synchronisé"} tone={messages.some((m) => m.status === "En attente") ? "warn" : "ok"} />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <Panel title="Activité sur 12 mois" sub="Consultations et passages aux urgences" className="xl:col-span-2">
          <Lines labels={MONTHS} series={[{ name: "Consultations", values: SERIES.consultations }, { name: "Urgences", values: SERIES.urgences }]} />
        </Panel>
        <Panel title="Alertes à traiter" sub="Mises à jour en temps réel">
          <ul className="flex flex-col gap-2">
            {alerts.slice(0, 7).map((a, i) => (
              <li key={i}><Link href={a.href} className="flex items-start gap-2 rounded-lg border border-line px-3 py-2 text-sm hover:bg-bg"><span className={a.tone === "danger" ? "text-danger" : "text-warn"}>●</span><span className="flex-1">{a.text}</span><span className="text-muted">→</span></Link></li>
            ))}
          </ul>
        </Panel>
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <Panel title="Recettes mensuelles" sub="Millions de FCFA">
          <Bars values={SERIES.recettes} labels={MONTHS} unit="M FCFA" highlightLast />
        </Panel>
        <Panel title="Recettes par payeur" sub="Mois en cours">
          <Donut center="362 M" sub="FCFA" parts={[{ label: "Patients (ticket modérateur)", value: 118 }, { label: "SEN-CSU et mutuelles", value: 96 }, { label: "IPM", value: 72 }, { label: "Assurances privées", value: 41 }, { label: "État (gratuités)", value: 35 }]} />
        </Panel>
        <Panel title="Occupation par service" actions={<Link href="/demo/lits" className="text-xs font-semibold text-primary">Plan des lits →</Link>}>
          <HBars items={byService.slice(0, 7)} unit=" %" max={100} />
        </Panel>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Panel title="Qualité et sécurité">
          <ul className="flex flex-col gap-3 text-sm">
            <li className="flex justify-between"><span>Durée moyenne de séjour</span><b>5,8 jours</b></li>
            <li className="flex justify-between"><span>Taux de réhospitalisation à 30 j</span><b>7,2 %</b></li>
            <li className="flex justify-between"><span>Infections nosocomiales signalées</span><Badge tone="warn">3 ce mois</Badge></li>
            <li className="flex justify-between"><span>Checklist OMS remplie au bloc</span><Badge tone="ok">96 %</Badge></li>
            <li className="flex justify-between"><span>Satisfaction des patients</span><b>4,1 / 5</b></li>
          </ul>
        </Panel>
        <Panel title="Temps d'attente">
          <ul className="flex flex-col gap-3 text-sm">
            <li className="flex justify-between"><span>Accueil → consultation</span><b>42 min</b></li>
            <li className="flex justify-between"><span>Urgences, niveau 2</span><Badge tone="ok">8 min</Badge></li>
            <li className="flex justify-between"><span>Urgences, niveau 3</span><Badge tone="warn">36 min</Badge></li>
            <li className="flex justify-between"><span>Rendu d&apos;un bilan sanguin</span><b>2 h 10</b></li>
            <li className="flex justify-between"><span>Caisse</span><b>6 min</b></li>
          </ul>
        </Panel>
        <Panel title="Maturité numérique (HIMSS EMRAM)">
          <div className="flex items-end gap-1.5">
            {[0, 1, 2, 3, 4, 5, 6, 7].map((s) => <div key={s} className="flex flex-1 flex-col items-center gap-1"><div className={s <= 5 ? "w-full rounded bg-primary" : "w-full rounded bg-bg"} style={{ height: 14 + s * 9 }} /><span className="text-[11px] text-muted">{s}</span></div>)}
          </div>
          <p className="mt-3 text-sm">Stade <b>5</b> atteint : dossier intégré, prescription connectée et imagerie numérique. Objectif : stade 6.</p>
        </Panel>
      </div>
    </>
  );
}

export function Dashboard() {
  const [tab, setTab] = useState("main");
  return (
    <>
      <ModuleHead id="tableau-de-bord" actions={<Link href="/demo/vue-nationale" className="rounded-lg bg-primary px-3.5 py-2 text-sm font-semibold text-white">Vue nationale →</Link>} />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "main", label: "Vue d'ensemble" }, { id: "live", label: "En direct" }, { id: "act", label: "Activité par service" }, { id: "comp", label: "Comparaison" }, { id: "obj", label: "Objectifs" }, { id: "rapport", label: "Rapport mensuel" }]} />
      <div className="mt-5">{tab === "rapport" ? <DbRapport /> : tab === "live" ? <DbLive /> : tab === "act" ? <DbActivite /> : tab === "comp" ? <DbComparaison /> : tab === "obj" ? <DbObjectifs /> : <DashboardMain />}</div>
    </>
  );
}
