import Link from "next/link";
import { Card, PageHeader } from "@/components/ui";
import { getStaff } from "@/lib/session";

export const metadata = { title: "Éditions imprimables" };

// Catalogue des documents imprimables (A4, ticket, étiquette, bracelet, carte) et de l'endroit où les obtenir.
const CATALOG: { module: string; docs: [string, string, string | null][] }[] = [
  { module: "Accueil et dossier", docs: [["Carte patient (format carte bancaire)", "Dossier du patient › Carte patient", null], ["Bracelet d'identification", "Dossier du patient › Bracelet", null], ["Certificats, arrêts de travail, ITT, attestations d'hospitalisation et de présence, courriers", "Dossier du patient › Documents", null], ["Fiche de secours (mode dégradé)", "Menu › Fiche de secours", "/secours"]] },
  { module: "Consultation et prescription", docs: [["Ordonnance sécurisée (code de vérification)", "Consultation › Ordonnance, ou Prescriptions", "/prescriptions"], ["Compte rendu signé", "Comptes rendus", "/comptes-rendus"], ["Fiche de référence / contre-référence", "Références", "/references"]] },
  { module: "Hospitalisation et services", docs: [["Compte rendu de sortie", "Hospitalisations › séjour › Sortie", "/admissions"], ["Compte rendu opératoire", "Bloc opératoire", "/bloc"], ["Certificat de décès et documents de la morgue", "Décès et morgue", "/deces"], ["Fiche de visite à domicile", "Perdus de vue › Visites", "/suivi-communautaire/visites"]] },
  { module: "Laboratoire et imagerie", docs: [["Étiquettes de tubes (code-barres)", "Laboratoire › demande › Étiquettes", "/labo"], ["Compte rendu de biologie", "Laboratoire › demande › Imprimer", "/labo"], ["Compte rendu d'imagerie", "Imagerie › examen › Imprimer", "/imagerie"]] },
  { module: "Pharmacie", docs: [["Fiche d'inventaire physique", "Pharmacie › Inventaire", "/pharmacie/inventaire"], ["Reçu de vente au comptoir", "Pharmacie › Vente au comptoir", "/pharmacie/comptoir"], ["Déclaration de pharmacovigilance", "Pharmacie › Pharmacovigilance", "/pharmacie/vigilance"]] },
  { module: "Facturation et caisse", docs: [["Facture et reçu (code de vérification)", "Facturation › facture › Imprimer", "/factures"], ["Devis", "Devis", "/devis"], ["Reçu de caution / avoir", "Dossier du patient › Cautions et avoirs", null], ["Arrêté de caisse (Z)", "Caisse › session › Arrêté", "/caisse"], ["Bordereau d'envoi au tiers payant", "Tiers payant", "/tiers-payant"]] },
  { module: "Gestion", docs: [["Bon de commande", "Achats › commande › Imprimer", "/achats"], ["Bulletin de paie", "Ressources humaines › Paie", "/rh"], ["Étiquette d'équipement (QR)", "Maintenance › équipement", "/maintenance"], ["Rapport mensuel signé de la direction", "Pilotage › Rapport mensuel", "/pilotage/rapport"]] },
  { module: "Accueil du public", docs: [["Ticket de file d'attente", "Borne", "/borne"]] },
];

export default async function Page() {
  await getStaff();
  return (
    <>
      <PageHeader title="Éditions imprimables" subtitle="Tous les documents imprimables, au format A4 ou spécial, et où les trouver. Chaque édition s'imprime ou s'enregistre en PDF depuis le navigateur." />
      <div className="grid gap-6 lg:grid-cols-2">
        {CATALOG.map((c) => (
          <Card key={c.module} title={c.module}>
            <ul className="space-y-2 text-sm" data-module={c.module}>
              {c.docs.map(([doc, where, href]) => (
                <li key={doc}><b>{doc}</b><br /><span className="text-muted">{href ? <Link className="text-primary underline" href={href}>{where}</Link> : where}</span></li>
              ))}
            </ul>
          </Card>
        ))}
      </div>
      <p className="mt-6 text-xs text-muted">Les documents médicaux, ordonnances, factures et certificats de décès portent un code de vérification : toute personne peut en contrôler l&apos;authenticité sur la page publique /verifier, sans voir de donnée médicale.</p>
    </>
  );
}
