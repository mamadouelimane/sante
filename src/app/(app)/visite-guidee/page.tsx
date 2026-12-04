import Link from "next/link";
import { Card, Notice, PageHeader } from "@/components/ui";
import { getStaff } from "@/lib/session";

type Step = [href: string, title: string, show: string];
const TOURS: { key: string; title: string; who: string; steps: Step[] }[] = [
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
      <PageHeader title="Visite guidée" subtitle={tour ? `${tour.title} · ${tour.steps.length} étapes` : "Parcours de démonstration par profil"} actions={tour ? <Link className="text-sm text-primary" href="/visite-guidee">Tous les parcours</Link> : undefined} />
      {demo && <Notice tone="info">Établissement de démonstration : toutes les données sont fictives. Pour changer de profil, utilisez « Voir l&apos;application en tant que » dans le menu.</Notice>}
      {!tour ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3" data-parcours>{TOURS.map((t) => (
          <Card key={t.key} title={t.title}>
            <p className="text-sm text-muted">Compte : {t.who}</p>
            <p className="mt-1 text-sm">{t.steps.map((s) => s[1]).join(" · ")}</p>
            <Link className="mt-3 inline-block text-sm font-semibold text-primary" href={`/visite-guidee?profil=${t.key}`} data-profil={t.key}>Commencer ce parcours</Link>
          </Card>))}</div>
      ) : (
        <ol className="grid gap-3" data-etapes>{tour.steps.map(([href, title, show], i) => (
          <li key={href} className="flex gap-3 rounded-[var(--radius-card)] border border-line bg-surface p-4">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-bold text-white">{i + 1}</span>
            <div><Link className="font-semibold text-primary" href={href}>{title}</Link><p className="text-sm text-muted">{show}</p></div>
          </li>))}</ol>
      )}
    </>
  );
}
