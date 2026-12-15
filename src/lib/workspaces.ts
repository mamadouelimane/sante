import type { Role } from "@/lib/types";

/** Espaces de travail : chaque agent arrive sur la file de son service et n'a sous la main que ses écrans. */
export type WorkspaceKey =
  | "accueil" | "urgences" | "consultation" | "hospitalisation" | "bloc" | "laboratoire" | "imagerie"
  | "pharmacie" | "caisse" | "finances" | "rh" | "direction" | "support" | "administration";

export type Workspace = { key: WorkspaceKey; label: string; short: string; icon: string; roles: Role[]; nav: { href: string; label: string }[] };

export const WORKSPACES: Workspace[] = [
  { key: "accueil", label: "Accueil et admissions", short: "Accueil", icon: "accueil", roles: ["admin", "accueil", "secretariat"],
    nav: [{ href: "/patients", label: "Patients" }, { href: "/rendez-vous", label: "Rendez-vous" }, { href: "/rendez-vous/planning", label: "Planning des vacations" }, { href: "/rendez-vous/non-honores", label: "Rendez-vous non honorés" }, { href: "/salle-attente", label: "Salle d'attente" }, { href: "/admissions", label: "Admissions" }, { href: "/lits", label: "Lits libres" }, { href: "/lits/sorties", label: "Sorties prévues" }, { href: "/soins/reanimation/lits", label: "Tableau de réanimation" }, { href: "/lits/transferts", label: "Transferts" }, { href: "/secretariat", label: "Secrétariat" }] },
  { key: "urgences", label: "Urgences", short: "Urgences", icon: "soins", roles: ["admin", "medecin", "infirmier"],
    nav: [{ href: "/urgences", label: "Tableau des urgences" }, { href: "/urgences/box", label: "Plan des box" }, { href: "/urgences/tableau", label: "Écran mural" }, { href: "/patients", label: "Patients" }, { href: "/lits", label: "Lits" }, { href: "/urgences/indicateurs", label: "Indicateurs" }] },
  { key: "consultation", label: "Consultation", short: "Consultation", icon: "journee", roles: ["admin", "medecin", "infirmier"],
    nav: [{ href: "/services-cliniques", label: "Services cliniques" }, { href: "/opd", label: "Consultations du jour" }, { href: "/rendez-vous", label: "Mon agenda" }, { href: "/patients", label: "Mes patients" }, { href: "/comptes-rendus", label: "Comptes rendus" }, { href: "/references", label: "Références" }] },
  { key: "hospitalisation", label: "Hospitalisation", short: "Hospitalisation", icon: "soins", roles: ["admin", "medecin", "infirmier"],
    nav: [{ href: "/lits", label: "Plan des lits" }, { href: "/admissions", label: "Patients hospitalisés" }, { href: "/soins", label: "Soins à faire" }, { href: "/chevet", label: "Au chevet" }, { href: "/patients", label: "Patients" }, { href: "/maternite", label: "Maternité" }, { href: "/maternite/salle-naissance", label: "Salle de naissance" }, { href: "/maternite/postnatal", label: "Suivi postnatal" }] },
  { key: "bloc", label: "Bloc opératoire", short: "Bloc", icon: "soins", roles: ["admin", "medecin", "infirmier"],
    nav: [{ href: "/bloc", label: "Programme opératoire" }, { href: "/bloc/temps-reel", label: "Bloc en temps réel" }, { href: "/bloc/sspi", label: "Salle de réveil (SSPI)" }, { href: "/bloc/ambulatoire", label: "Chirurgie ambulatoire" }, { href: "/bloc/materiel", label: "Matériel du programme" }, { href: "/bloc/attente", label: "Liste d'attente" }, { href: "/bloc/preparation", label: "Préparation" }, { href: "/bloc/vacations", label: "Vacations" }, { href: "/bloc/indicateurs", label: "Indicateurs" }] },
  { key: "laboratoire", label: "Laboratoire", short: "Laboratoire", icon: "plateau", roles: ["admin", "labo"],
    nav: [{ href: "/labo", label: "Demandes et résultats" }, { href: "/labo/tournee", label: "Tournée de prélèvements" }, { href: "/labo/reception", label: "Réception des prélèvements" }, { href: "/labo/paillasse", label: "Paillasse (saisie en série)" }, { href: "/labo/sous-traitance", label: "Sous-traitance" }, { href: "/labo/serotheque", label: "Sérothèque" }, { href: "/labo/reactifs", label: "Lots de réactifs" }, { href: "/labo/microbiologie", label: "Microbiologie" }, { href: "/labo/automates", label: "Automates" }, { href: "/labo/qualite", label: "Contrôle qualité" }, { href: "/banque-de-sang", label: "Banque de sang" }, { href: "/banque-de-sang/stock", label: "Stock de sang" }, { href: "/banque-de-sang/donneurs", label: "Donneurs de sang" }, { href: "/banque-de-sang/qualification", label: "Qualification des dons" }, { href: "/banque-de-sang/chaine-du-froid", label: "Chaîne du froid (sang)" }] },
  { key: "imagerie", label: "Imagerie", short: "Imagerie", icon: "plateau", roles: ["admin", "imagerie"],
    nav: [{ href: "/imagerie", label: "Demandes et examens" }, { href: "/imagerie/planning", label: "Planning" }, { href: "/imagerie/salles", label: "Salles d'imagerie" }, { href: "/imagerie/irm", label: "Sécurité IRM" }, { href: "/imagerie/qualite", label: "Qualité des clichés" }, { href: "/imagerie/protocoles", label: "Protocoles et modèles" }, { href: "/patients", label: "Patients" }] },
  { key: "pharmacie", label: "Pharmacie", short: "Pharmacie", icon: "plateau", roles: ["admin", "pharmacie"],
    nav: [{ href: "/pharmacie", label: "Ordonnances et stock" }, { href: "/pharmacie/validation", label: "Validation pharmaceutique" }, { href: "/pharmacie/journaliere", label: "Dispensation journalière" }, { href: "/pharmacie/comptoir", label: "Comptoir" }, { href: "/pharmacie/inventaire", label: "Inventaire" }, { href: "/pharmacie/stupefiants", label: "Stupéfiants" }, { href: "/pharmacie/vigilance", label: "Vigilance" }] },
  { key: "caisse", label: "Caisse et facturation", short: "Caisse", icon: "finances", roles: ["admin", "caisse", "accueil"],
    nav: [{ href: "/caisse", label: "Caisse du jour" }, { href: "/caisse/supervision", label: "Supervision des caisses" }, { href: "/factures/a-facturer", label: "À facturer" }, { href: "/factures", label: "Factures" }, { href: "/devis", label: "Devis" }, { href: "/tiers-payant", label: "Tiers payant" }, { href: "/tiers-payant/rejets", label: "Rejets des organismes" }, { href: "/patients", label: "Patients" }] },
  { key: "finances", label: "Comptabilité et finances", short: "Finances", icon: "finances", roles: ["admin", "comptable", "direction"],
    nav: [{ href: "/comptabilite", label: "Comptabilité" }, { href: "/comptabilite/saisie", label: "Saisie par journal" }, { href: "/comptabilite/editions", label: "Éditions" }, { href: "/comptabilite/tresorerie", label: "Trésorerie" }, { href: "/comptabilite/rapprochement", label: "Rapprochement" }, { href: "/tiers-payant", label: "Tiers payant" }, { href: "/comptabilite/etats", label: "États financiers" }, { href: "/controle-interne", label: "Contrôle interne" }] },
  { key: "rh", label: "Ressources humaines", short: "RH", icon: "logistique", roles: ["admin", "rh"],
    nav: [{ href: "/rh", label: "Personnel" }, { href: "/rh/conges", label: "Congés" }, { href: "/rh/planning", label: "Planning" }, { href: "/rh/paie", label: "Paie" }, { href: "/garde", label: "Gardes" }] },
  { key: "direction", label: "Direction", short: "Direction", icon: "pilotage", roles: ["admin", "direction"],
    nav: [{ href: "/tableaux-de-bord", label: "Tableaux de bord" }, { href: "/pilotage", label: "Pilotage" }, { href: "/validations", label: "Validations" }, { href: "/controle-interne", label: "Contrôle interne" }, { href: "/qualite", label: "Qualité" }, { href: "/rapports", label: "Rapports" }] },
  { key: "support", label: "Logistique et support", short: "Support", icon: "logistique", roles: ["admin", "achats", "technique", "qualite", "communication", "archives", "secretariat"],
    nav: [{ href: "/logistique", label: "Logistique" }, { href: "/achats", label: "Achats" }, { href: "/maintenance", label: "Maintenance" }, { href: "/qualite", label: "Qualité" }, { href: "/communication", label: "Communication" }, { href: "/communication/messages", label: "Messagerie" }, { href: "/archives", label: "Archives" }] },
  { key: "administration", label: "Administration", short: "Admin", icon: "administration", roles: ["admin"],
    nav: [{ href: "/parametres", label: "Paramètres" }, { href: "/parametres/cloisonnement", label: "Cloisonnement" }, { href: "/securite", label: "Sécurité" }, { href: "/protection-donnees", label: "Protection des données" }, { href: "/parametres/utilisateurs", label: "Utilisateurs" }, { href: "/support", label: "Support" }] },
];

export const WS = new Map(WORKSPACES.map((w) => [w.key, w]));

/** Espaces par défaut d'un rôle (quand l'administration n'en a pas attribué). */
const DEFAULT_BY_ROLE: Record<Role, WorkspaceKey[]> = {
  admin: ["direction", "administration", "accueil", "consultation", "hospitalisation", "urgences", "bloc", "laboratoire", "imagerie", "pharmacie", "caisse", "finances", "rh", "support"],
  medecin: ["consultation", "hospitalisation", "urgences", "bloc"], infirmier: ["hospitalisation", "urgences", "consultation", "bloc"],
  accueil: ["accueil", "caisse"], labo: ["laboratoire"], imagerie: ["imagerie"], pharmacie: ["pharmacie"], caisse: ["caisse"],
  comptable: ["finances"], rh: ["rh"], direction: ["direction", "finances"], technique: ["support"], achats: ["support"], qualite: ["support", "direction"],
  secretariat: ["accueil", "support"], communication: ["support"], archives: ["support"],
};

export function workspacesFor(role: Role, assigned: readonly string[] | null | undefined, extraRoles: readonly Role[] = []): Workspace[] {
  const roles = [role, ...extraRoles];
  const requested = assigned?.length ? assigned : roles.flatMap((key) => DEFAULT_BY_ROLE[key] ?? []);
  return Array.from(new Set(requested)).flatMap((key) => {
    const workspace = WS.get(key as WorkspaceKey);
    return workspace && roles.some((value) => workspace.roles.includes(value)) ? [workspace] : [];
  });
}

export const UI_STYLES = { gravity: "Gravity (espaces de travail)", expanse: "Type MEDITECH Expanse (tableau de widgets)", epic: "Type Epic (barre d'activités et dossiers en onglets)" } as const;
export type UiStyle = keyof typeof UI_STYLES;
