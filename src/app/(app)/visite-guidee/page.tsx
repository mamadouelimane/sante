import Link from "next/link";
import { Card, Notice, PageHeader } from "@/components/ui";
import { getStaff } from "@/lib/session";
import { PrintButton } from "@/components/print-button";
import { prepareDemo } from "./actions";

type Step = [href: string, title: string, show: string, minutes?: number];
const TOURS: { key: string; title: string; who: string; steps: Step[] }[] = [
  { key: "ministere", title: "Présentation au ministère (30 minutes)", who: "demo@ (administrateur) ; changer de profil depuis le menu quand c'est indiqué", steps: [
    ["/urgences/box", "Un patient arrive aux urgences", "Tri, box, attente en direct. Ouvrir un patient : constantes, examens demandés, décision d'hospitaliser.", 3],
    ["/lits/capacite", "Trouver un lit", "Lits libres par service, sorties prévues, demandes en attente ; puis Tension hospitalière et transfert vers un autre hôpital si besoin.", 2],
    ["/bloc/temps-reel", "Le bloc opératoire", "Étapes de l'intervention, check-list de sécurité, salle de réveil, écran pour les familles.", 3],
    ["/chevet", "Les soins au lit du patient", "Plan de soins, administration des médicaments tracée, surveillance ; le dossier se remplit en marchant.", 3],
    ["/factures", "Facturer sans perte", "Facture issue des actes réalisés, part de l'organisme payeur, paiement Wave ou Orange Money, rejets suivis.", 3],
    ["/portail", "Ce que voit le patient", "Espace patient installable : rendez-vous, résultats, ordonnances, paiement, préférences SMS ou WhatsApp.", 2],
    ["/tableaux-de-bord/direction-generale", "Le directeur pilote", "Activité, occupation, recettes, recouvrement, comparés aux objectifs ; puis les contrats d'objectifs des services.", 4],
    ["/qualite/certification", "Qualité et sécurité", "Événements indésirables, auto-évaluation de certification, satisfaction par service, gestion de crise.", 3],
    ["/pilotage/national", "Remontées nationales", "Indicateurs partagés, rapport mensuel DHIS2, surveillance des maladies à déclaration obligatoire.", 3],
    ["/securite/conformite/dossier", "Confiance et conformité", "Traçabilité des accès aux dossiers, registre d'intégrité scellé, dossier pour la CDP.", 2],
    ["/patrimoine", "Toute la gestion de l'hôpital", "En une minute : RH et pointage, maintenance, parc automobile, patrimoine, sûreté, comptabilité complète.", 2],
  ] },
  { key: "direction", title: "Direction et ministère", who: "demo@ ou demo.direction@", steps: [
    ["/lits/capacite", "Capacité de l'établissement", "Lits libres, occupation, sorties prévues et solde prévisionnel par service : la réunion des lits en une page."],
    ["/caisse/supervision", "Supervision des caisses", "Toutes les caisses ouvertes en direct, espèces attendues, écarts de clôture."],
    ["/tiers-payant/rejets", "Rejets des organismes payeurs", "Motifs classés, taux de rejet par organisme, montants récupérés."],
    ["/parametres/interoperabilite", "Rapport DHIS2", "Envoi du rapport mensuel au système d'information sanitaire national."],
    ["/securite/registre", "Registre d'intégrité", "Chaque document médical scellé dans une chaîne d'empreintes vérifiable."],
    ["/securite/conformite/dossier", "Dossier de conformité", "Le dossier à remettre à la Commission de protection des données personnelles."],
  ] },
  { key: "medecin", title: "Médecin", who: "demo.medecin1@", steps: [
    ["/urgences/box", "Plan des box des urgences", "Chaque box avec son patient, son niveau de tri, son attente ; circuit court."],
    ["/urgences/uhcd", "Unité d'observation", "Durée écoulée et restante, alerte avant l'échéance, décision."],
    ["/soins/reanimation/lits", "Tableau de réanimation", "Gravité, ventilation, dispositifs invasifs et bilan des 24 h par lit."],
    ["/oncologie/hopital-de-jour", "Hôpital de jour de chimiothérapie", "Feu vert sur le bilan du jour, préparation par la pharmacie, perfusion tracée."],
    ["/maternite/salle-naissance", "Salle de naissance", "Femmes en travail, alertes du partogramme, prochaine surveillance due."],
    ["/sante-mentale/soins-sans-consentement", "Soins sans consentement", "Certificats dus et en retard, sorties de courte durée, registre."],
  ] },
  { key: "infirmier", title: "Infirmier", who: "demo.infirmier@", steps: [
    ["/pediatrie/hospitalises", "Enfants hospitalisés", "PEWS et alertes, poids, entrées et sorties, diurèse en ml/kg/h."],
    ["/dialyse/postes", "Postes de dialyse", "Générateurs, isolement des porteurs de l'hépatite B, séances manquées et rattrapages."],
    ["/maternite/kangourou", "Méthode kangourou", "Prise de poids des bébés de faible poids, portage, critères de sortie."],
    ["/pediatrie/vaccination", "Rattrapage vaccinal", "Enfants en retard, relance SMS, doses rattrapées en consultation."],
    ["/logistique/dotations", "Armoire du service", "Inventaire et demande de réapprovisionnement au magasin en un clic."],
    ["/hygiene/aes", "Accident d'exposition au sang", "Déclaration confidentielle et suivi par le référent."],
  ] },
  { key: "accueil", title: "Accueil et caisse", who: "demo.accueil@ et demo.caisse@", steps: [
    ["/rendez-vous/planning", "Planning des vacations", "Plages des médecins, absences, rendez-vous à reporter avec SMS."],
    ["/rendez-vous/non-honores", "Rendez-vous non honorés", "Taux d'absence, relance, patients à recontacter."],
    ["/caisse", "Caisse du jour", "Encaissement, Wave et Orange Money, clôture avec remises au coffre."],
    ["/restauration/cuisine", "Commande de la cuisine", "Plateaux par service et régime, patients à jeun pour le bloc."],
  ] },
  { key: "plateaux", title: "Laboratoire, pharmacie, imagerie, banque de sang", who: "demo.labo@ et demo.pharmacie@", steps: [
    ["/imagerie/salles", "Salles d'imagerie", "Patients attendus, présents, en cours ; pannes et examens à reprogrammer."],
    ["/banque-de-sang/stock", "Stock de sang", "Seuils, couverture en jours, bon de commande, péremptions."],
    ["/banque-de-sang/donneurs", "Donneurs et collectes", "Aptitude, dons, appel des donneurs aptes par SMS."],
    ["/bloc/temps-reel", "Bloc opératoire en temps réel", "Étapes de chaque intervention, salle de réveil, écran des familles."],
  ] },
  { key: "supports", title: "Services supports", who: "demo.technique@ et demo@", steps: [
    ["/maintenance/echeancier", "Maintenance préventive", "Visites en retard et à venir, disponibilité des équipements vitaux."],
    ["/samu/disponibilite", "Ambulances", "Disponibilité sur 7 jours, motif des mises hors service, délais de régulation."],
    ["/morgue", "Morgue", "Casiers, documents remis, frais selon le tarif de l'établissement."],
    ["/rh/remplacements", "Remplacements et échanges de gardes", "Agents en congé encore planifiés, postes non couverts."],
    ["/hygiene/environnement", "Surveillance de l'environnement", "Prélèvements, non-conformités et actions correctives."],
  ] },
];

/** Visite guidée : parcours de démonstration par profil, page après page, avec ce qu'il faut montrer sur chacune. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await getStaff();
  const sp = await searchParams;
  const demo = !!(staff.clinic as unknown as { is_demo?: boolean } | null)?.is_demo;
  const tour = TOURS.find((t) => t.key === sp.profil);
  return (
    <>
      <PageHeader title="Visite guidée" subtitle={tour ? `${tour.title} · ${tour.steps.length} étapes` : "Parcours de démonstration par profil"} actions={tour ? <><PrintButton /><Link className="text-sm text-primary print:hidden" href="/visite-guidee">Tous les parcours</Link></> : undefined} />
      {demo && <Notice tone="info">Établissement de démonstration : toutes les données sont fictives. Pour changer de profil, utilisez « Voir l&apos;application en tant que » dans le menu.</Notice>}
      {sp.prete && <Notice tone="ok">Démonstration prête : {sp.prete} éléments du jour créés, la veille est close et les anciennes alertes sont soldées.</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      {demo && staff.role === "admin" && !tour && (
        <div className="mb-4"><Card title="Avant une présentation">
          <p className="text-sm text-muted">Chaque matin la démonstration reçoit automatiquement une journée fraîche (urgences, consultations, rendez-vous, bloc, laboratoire). Ce bouton la refait tout de suite : il clôt les dossiers restés ouverts de la veille, solde les alertes de plus de deux heures et les doublons, puis ajoute l&apos;activité du moment.</p>
          <form action={prepareDemo} className="mt-3"><button className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white" data-preparer>Préparer la démonstration</button></form>
          <p className="mt-2 text-xs text-muted">Pensez aussi à re-sceller le registre d&apos;intégrité (Sécurité › Registre) si un contrôle l&apos;a signalé.</p>
        </Card></div>
      )}
      {!tour ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3" data-parcours>{TOURS.map((t) => (
          <Card key={t.key} title={t.title}>
            <p className="text-sm text-muted">Compte : {t.who}</p>
            <p className="mt-1 text-sm">{t.steps.map((s) => s[1]).join(" · ")}</p>
            <Link className="mt-3 inline-block text-sm font-semibold text-primary" href={`/visite-guidee?profil=${t.key}`} data-profil={t.key}>Commencer ce parcours</Link>
          </Card>))}</div>
      ) : (
        <>
        {tour.steps.some((x) => x[3]) && <p className="mb-3 text-sm" data-duree>Durée prévue : {tour.steps.reduce((t, x) => t + (x[3] ?? 0), 0)} minutes, puis les questions. Cette page s&apos;imprime comme aide-mémoire.</p>}
        <ol className="grid gap-3" data-etapes>{tour.steps.map(([href, title, show, minutes], i) => (
          <li key={href} className="flex gap-3 rounded-[var(--radius-card)] border border-line bg-surface p-4">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-bold text-white">{i + 1}</span>
            <div><Link className="font-semibold text-primary" href={href}>{title}</Link>{minutes ? <span className="ml-2 text-xs text-muted">{minutes} min</span> : null}<p className="text-sm text-muted">{show}</p></div>
          </li>))}</ol>
        </>
      )}
    </>
  );
}
