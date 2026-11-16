"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { MONTHS } from "../data";
import { useDemo } from "../store";
import { Badge, Btn, Kpi, Lines, Panel, cx } from "../ui";
import type { Patient } from "../data";

/* ================================================================ Visite guidée pas à pas */
export const TOUR_STEPS: { href: string; title: string; say: string; do: string }[] = [
  { href: "/demo/rendez-vous", title: "L'arrivée de la patiente", say: "Aminata Diop, 34 ans, drépanocytaire, a rendez-vous à 10 h 20. Elle a reçu un rappel par SMS la veille.", do: "Elle est déjà marquée « Arrivée » : cliquez sur « Consulter » sur sa ligne." },
  { href: "/demo/admission", title: "Les droits vérifiés en temps réel", say: "Un clic interroge la mutuelle CSU : prise en charge à 80 %, sans photocopie ni attente.", do: "Cliquez sur « Vérifier les droits »." },
  { href: "/demo/consultations?p=p1", title: "La consultation et la sécurité", say: "Le médecin saisit les constantes, le diagnostic CIM-11 et l'ordonnance. Le logiciel connaît les allergies de la patiente.", do: "Ajoutez « Amoxicilline » : l'ordonnance est bloquée (allergie à la pénicilline). Retirez-la puis validez." },
  { href: "/demo/laboratoire", title: "Le laboratoire", say: "La demande arrive au laboratoire sans papier. Une valeur dangereuse déclenche une alerte et un appel tracé au médecin.", do: "Ouvrez une demande « Valeurs critiques »." },
  { href: "/demo/pharmacie", title: "La pharmacie", say: "L'ordonnance est dispensée ; le stock baisse lot par lot ; la commande à la SEN-PNA se prépare toute seule.", do: "Cliquez sur « Dispenser »." },
  { href: "/demo/caisse", title: "Le paiement mobile", say: "La patiente ne paie que sa part, sur son téléphone, par Wave ou Orange Money. Le reçu part par SMS.", do: "Choisissez une facture, puis « Wave »." },
  { href: "/demo/tiers-payant", title: "Le remboursement par la CSU", say: "La part de la mutuelle part électroniquement. Les virements reçus sont rapprochés automatiquement.", do: "Ouvrez l'onglet « Rapprochement des virements »." },
  { href: "/demo/urgences", title: "Les urgences", say: "Chaque patient est trié par gravité ; les délais dépassés passent au rouge.", do: "Ouvrez l'onglet « Fiche de tri »." },
  { href: "/demo/reanimation", title: "La réanimation en direct", say: "Les moniteurs remontent les constantes toutes les deux secondes ; les alarmes sont visibles de tout le service.", do: "Cliquez sur un lit en alarme." },
  { href: "/demo/interoperabilite", title: "Connecté au système national", say: "Chaque acte part vers le dossier patient national, DHIS2 et la CSU. Même sans Internet, l'hôpital continue.", do: "Cochez « Simuler une coupure Internet », puis décochez : tout se synchronise." },
  { href: "/demo/tableau-de-bord", title: "Le pilotage par la direction", say: "Activité, recettes, occupation et qualité, en temps réel, comparés aux autres hôpitaux.", do: "Ouvrez l'onglet « En direct »." },
  { href: "/demo/vue-nationale", title: "La vue du Ministère", say: "Les 14 régions, les lits disponibles, les ruptures et les épidémies, sur un seul écran.", do: "Ouvrez l'onglet « Épidémies » et déclenchez la riposte à Kolda." },
];
export function TourCard() {
  const { tour, setTour } = useDemo();
  const router = useRouter();
  const go = (n: number) => { setTour(n); router.push(TOUR_STEPS[n].href); };
  useEffect(() => {
    if (tour === null) return;
    const k = (e: KeyboardEvent) => { const el = e.target as HTMLElement; if (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT") return; if (e.key === "ArrowRight" && tour < TOUR_STEPS.length - 1) go(tour + 1); if (e.key === "ArrowLeft" && tour > 0) go(tour - 1); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  });
  if (tour === null) return null;
  const s = TOUR_STEPS[tour];
  return (
    <div className="fixed bottom-4 left-4 z-[60] w-[min(420px,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-primary/30 bg-surface shadow-2xl">
      <div className="flex items-center justify-between bg-primary px-4 py-2 text-white"><b className="text-sm">★ Visite guidée · étape {tour + 1} / {TOUR_STEPS.length} <span className="font-normal opacity-70">(flèches ← →)</span></b><button onClick={() => setTour(null)} className="text-white/80 hover:text-white" aria-label="Fermer la visite">✕</button></div>
      <div className="h-1 bg-primary-soft"><div className="h-1 bg-accent transition-all" style={{ width: `${((tour + 1) / TOUR_STEPS.length) * 100}%` }} /></div>
      <div className="p-4">
        <div className="text-base font-bold">{s.title}</div>
        <p className="mt-1 text-sm">{s.say}</p>
        <p className="mt-2 rounded-lg bg-primary-soft px-3 py-2 text-sm text-primary"><b>À faire :</b> {s.do}</p>
        <div className="mt-3 flex justify-between"><Btn sm v="ghost" disabled={tour === 0} onClick={() => go(tour - 1)}>← Précédent</Btn>{tour < TOUR_STEPS.length - 1 ? <Btn sm onClick={() => go(tour + 1)}>Suivant →</Btn> : <Btn sm onClick={() => { setTour(null); router.push("/demo"); }}>Terminer</Btn>}</div>
      </div>
    </div>
  );
}

/* ================================================================ Tableau de bord : en direct */
const EVENTS = [
  ["Admission", "Médecine interne · lit 14", "info"], ["Paiement Wave", "3 400 FCFA · caisse 2", "ok"], ["Résultat validé", "NFS · urgences", "info"], ["Arrivée aux urgences", "niveau 3 · douleur abdominale", "warn"], ["Naissance", "fille, 3,2 kg · maternité", "ok"], ["Ordonnance dispensée", "pharmacie centrale", "info"], ["Paiement Orange Money", "12 000 FCFA · caisse 1", "ok"], ["Sortie", "Chirurgie · lit 6", "info"], ["Valeur critique", "glycémie 0,42 g/l · réanimation", "danger"], ["Demande CSU acceptée", "18 400 FCFA · Mutuelle de Pikine", "ok"], ["Téléconsultation", "Kédougou · dermatologie", "info"], ["Arrivée aux urgences", "niveau 2 · détresse respiratoire", "danger"],
] as const;
export function DbLive() {
  const [n, setN] = useState(6);
  useEffect(() => { const k = setInterval(() => setN((x) => x + 1), 2500); return () => clearInterval(k); }, []);
  const feed = Array.from({ length: Math.min(n, 14) }, (_, k) => { const i = n - 1 - k; const e = EVENTS[i % EVENTS.length]; const h = 8 * 60 + 12 + i * 3; return { id: i, t: `${String(Math.floor(h / 60) % 24).padStart(2, "0")}:${String(h % 60).padStart(2, "0")}`, what: e[0], d: e[1], tone: e[2] }; });
  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_440px]">
      <div className="flex flex-col gap-6">
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Kpi label="Patients présents dans l'hôpital" value={612 + (n % 7)} />
          <Kpi label="Encaissé aujourd'hui" value={`${(3.02 + n * 0.011).toFixed(2).replace(".", ",")} M FCFA`} tone="ok" />
          <Kpi label="Attente aux urgences" value={`${22 + (n % 5)} min`} />
          <Kpi label="Lits libres" value={Math.max(4, 31 - (n % 9))} />
        </div>
        <Panel title="Entrées aux urgences aujourd'hui (par heure)"><Lines labels={["7h", "8h", "9h", "10h", "11h", "12h", "13h", "14h"]} series={[{ name: "Aujourd'hui", values: [4, 9, 14, 13, 12, 11, 9, Math.min(15, 6 + (n % 8))] }, { name: "Moyenne", values: [5, 8, 12, 13, 12, 10, 9, 10], dashed: true }]} /></Panel>
      </div>
      <Panel title="Activité en direct" actions={<span className="flex items-center gap-1.5 text-xs font-semibold text-danger"><span className="h-2 w-2 animate-pulse rounded-full bg-danger" />EN DIRECT</span>} pad={false}>
        <ul className="divide-y divide-line">{feed.map((e, k) => <li key={e.id} className={cx("flex items-start gap-3 px-4 py-2.5 text-sm transition", k === 0 && "bg-primary-soft/50")}><span className="w-12 font-mono text-xs text-muted">{e.t}</span><span className={cx("mt-1.5 h-2 w-2 shrink-0 rounded-full", e.tone === "ok" ? "bg-ok" : e.tone === "danger" ? "bg-danger" : e.tone === "warn" ? "bg-warn" : "bg-info")} /><span><b>{e.what}</b><br /><span className="text-muted">{e.d}</span></span></li>)}</ul>
      </Panel>
    </div>
  );
}

/* ================================================================ Dossier : vaccinations et suivi */
export function DossierVaccins({ p }: { p: Patient }) {
  const child = p.age < 15;
  const list = child ? [["BCG", "Naissance", true], ["Polio 0", "Naissance", true], ["Pentavalent 1-2-3", "6, 10 et 14 semaines", true], ["Pneumocoque", "6, 10 et 14 semaines", true], ["Rougeole-Rubéole 1", "9 mois", true], ["Fièvre jaune", "9 mois", true], ["Rougeole-Rubéole 2", "15 mois", p.age > 2]] : [["Tétanos-diphtérie (rappel)", "tous les 10 ans", true], ["Hépatite B", "3 doses", p.conditions.includes("Hépatite B") ? false : true], ["Fièvre jaune", "dose unique", true], ["Covid-19", "schéma complet", true], ["Méningite A", "campagne", false]];
  return <Panel title="Carnet de vaccination électronique" sub="Partagé avec le Programme élargi de vaccination ; visible par le patient sur son portail"><ul className="grid gap-2 sm:grid-cols-2">{list.map(([v, a, ok]) => <li key={v as string} className={cx("flex items-center justify-between rounded-xl border px-3 py-2 text-sm", ok ? "border-ok/30 bg-ok-soft" : "border-warn/40 bg-warn-soft")}><span><b>{v}</b><br /><span className="text-xs text-muted">{a}</span></span><Badge tone={ok ? "ok" : "warn"}>{ok ? "✓ fait" : "à faire"}</Badge></li>)}</ul></Panel>;
}
export function DossierSuivi({ p }: { p: Patient }) {
  const tas = p.conditions.includes("Hypertension artérielle") ? [168, 162, 155, 149, 144, 141, 138, 136, 139, 135, 133, 131] : [124, 122, 126, 121, 119, 123, 120, 118, 122, 121, 119, 120];
  const hb = p.conditions.includes("Drépanocytose") ? [7.9, 8.1, 7.6, 8.4, 8.2, 7.8, 8.6, 8.3, 8.0, 8.5, 8.4, 8.4] : [12.8, 13.1, 12.9, 13.0, 13.2, 12.7, 13.1, 13.0, 12.9, 13.3, 13.1, 13.0];
  return <div className="grid gap-5 xl:grid-cols-2"><Panel title="Tension artérielle systolique sur 12 mois (mmHg)"><Lines labels={MONTHS} series={[{ name: "TA systolique", values: tas }]} refLine={{ value: 140, label: "140" }} /></Panel><Panel title="Hémoglobine sur 12 mois (g/dl)"><Lines labels={MONTHS} series={[{ name: "Hémoglobine", values: hb }]} refLine={{ value: 10, label: "10" }} /></Panel></div>;
}
