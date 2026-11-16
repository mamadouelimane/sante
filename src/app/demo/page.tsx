"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { TOUR_STEPS } from "@/demo/screens/deep9";
import { CORE, DOMAINS, MODULES } from "@/demo/modules";
import { useDemo } from "@/demo/store";
import { Badge, cx } from "@/demo/ui";
import { MonEspace } from "@/demo/screens/deep4";

const TOUR = [
  { href: "/demo/rendez-vous", t: "L'arrivée", d: "Aminata Diop, 34 ans, drépanocytaire, arrive à son rendez-vous de 10 h 20. On la marque « Arrivée »." },
  { href: "/demo/admission", t: "Les droits", d: "Un clic vérifie sa couverture : Mutuelle de santé de Pikine, prise en charge à 80 %." },
  { href: "/demo/consultations?p=p1", t: "La consultation", d: "Fièvre à 38,9 °C. Le médecin prescrit. Ajoutez « Amoxicilline » : l'allergie à la pénicilline bloque l'ordonnance." },
  { href: "/demo/laboratoire", t: "Le laboratoire", d: "La demande arrive au labo. Un potassium à 6,8 déclenche une alerte de valeur critique." },
  { href: "/demo/pharmacie", t: "La pharmacie", d: "L'ordonnance est dispensée, le stock baisse, la commande à la SEN-PNA se prépare toute seule." },
  { href: "/demo/caisse", t: "Le paiement", d: "La patiente ne paie que sa part, par Wave ou Orange Money, sur son téléphone." },
  { href: "/demo/interoperabilite", t: "Le dossier national", d: "Tout part vers le DPI national, DHIS2 et la SEN-CSU. Coupez Internet : l'hôpital continue de tourner." },
  { href: "/demo/vue-nationale", t: "La vue du Ministère", d: "Les 14 régions, les lits, les ruptures et les alertes épidémiques, en temps réel." },
];

export default function DemoHome() {
  const { reset, setTour } = useDemo();
  const router = useRouter();
  return (
    <div className="flex flex-col gap-8">
      <section className="overflow-hidden rounded-3xl bg-gradient-to-br from-[#0a3f33] via-[#0b6b55] to-[#13866b] p-8 text-white shadow-lg md:p-10">
        <div className="max-w-3xl">
          <Badge tone="ok">Version de démonstration · données fictives</Badge>
          <h1 className="mt-4 text-3xl font-black leading-tight md:text-4xl">Gravity Santé, le système d&apos;information hospitalier de référence pour le Sénégal</h1>
          <p className="mt-4 text-lg text-white/85">{CORE.length} modules hospitaliers et {MODULES.length - CORE.length} modules nationaux couvrent tout le système de santé, du guichet d&apos;accueil au tableau de bord du Ministère. Une seule saisie, un seul dossier par patient, relié au DPI national, à DHIS2 et à la CSU.</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <button onClick={() => { setTour(0); router.push(TOUR_STEPS[0].href); }} className="rounded-xl bg-white px-5 py-3 font-bold text-primary shadow">▶ Démarrer la visite guidée</button>
            <Link href="/demo/tableau-de-bord" className="rounded-xl border border-white/40 px-5 py-3 font-semibold text-white hover:bg-white/10">Tableau de bord de la direction</Link>
            <a href="/portail-patient" target="_blank" rel="noreferrer" className="rounded-xl border border-white/40 px-5 py-3 font-semibold text-white hover:bg-white/10">Portail patient ↗</a>
            <button onClick={reset} className="rounded-xl px-4 py-3 text-sm text-white/80 hover:text-white">↺ Remettre la démonstration à zéro</button>
          </div>
        </div>
        <div className="mt-8 grid grid-cols-2 gap-3 md:grid-cols-4">
          {[[String(MODULES.length), "modules"], ["9", "domaines fonctionnels"], ["8", "profils d'utilisateurs"], ["0", "ressaisie entre services"]].map(([v, l]) => <div key={l} className="rounded-2xl bg-white/10 p-4"><div className="text-3xl font-black">{v}</div><div className="text-sm text-white/80">{l}</div></div>)}
        </div>
      </section>

      <MonEspace />

      <section>
        <h2 className="mb-1 text-xl font-bold">La visite guidée : une patiente, tout l&apos;hôpital</h2>
        <p className="mb-4 text-sm text-muted">Suivez Aminata Diop en 8 étapes de 1 minute. Chaque action se répercute dans les autres modules.</p>
        <ol className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          {TOUR.map((s, i) => (
            <li key={s.t}><Link href={s.href} className="group flex h-full flex-col rounded-2xl border border-line bg-surface p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-primary hover:shadow-md">
              <span className="grid h-9 w-9 place-items-center rounded-full bg-primary text-sm font-black text-white">{i + 1}</span>
              <b className="mt-3">{s.t}</b><span className="mt-1 flex-1 text-sm text-muted">{s.d}</span>
              <span className="mt-3 text-sm font-semibold text-primary group-hover:underline">Ouvrir →</span>
            </Link></li>
          ))}
        </ol>
      </section>

      <section>
        <h2 className="mb-1 text-xl font-bold">Les {MODULES.length} modules</h2>
        <p className="mb-4 text-sm text-muted">Tous sont ouvrables. Phase 1 : socle à déployer en premier · phase 2 : extension · phase 3 : excellence.</p>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {DOMAINS.map((d) => { const mods = MODULES.filter((m) => m.domain === d.id); return (
            <div key={d.id} className="rounded-2xl border border-line bg-surface p-5 shadow-sm">
              <div className="mb-3 flex items-center gap-2"><span className="grid h-8 w-8 place-items-center rounded-lg text-white" style={{ background: d.color }}>{d.icon}</span><b>{d.name}</b><span className="ml-auto text-xs text-muted">{mods.length} modules</span></div>
              <ul className="flex flex-col">{mods.map((m) => <li key={m.id}><Link href={`/demo/${m.id}`} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-bg"><span className="flex-1">{m.name}</span><span className={cx("rounded px-1.5 text-[10px] font-bold", m.phase === 1 ? "bg-primary-soft text-primary" : m.phase === 2 ? "bg-info-soft text-info" : "bg-bg text-muted")}>P{m.phase}</span></Link></li>)}</ul>
            </div>); })}
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        {[["Pensé pour le Sénégal", "CSU, IPM, Plan Sésame, gratuités, Wave et Orange Money, CIM-11, wolof sur le portail, fonctionnement en cas de coupure."], ["Ouvert et interopérable", "HL7 FHIR R4, DHIS2, DICOM, LOINC. Les données appartiennent à l'État et restent hébergées au Sénégal."], ["Prêt à déployer", "Démarrage par les 15 modules du socle, formation intégrée, puis extension hôpital par hôpital."]].map(([t, d]) => <div key={t} className="rounded-2xl border border-line bg-surface p-5"><b>{t}</b><p className="mt-1 text-sm text-muted">{d}</p></div>)}
      </section>
    </div>
  );
}
