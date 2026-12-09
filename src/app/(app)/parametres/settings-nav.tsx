"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  ["/parametres", "Clinique"], ["/parametres/utilisateurs", "Utilisateurs et droits"], ["/parametres/personnel", "Registre du personnel"], ["/parametres/departements", "Départements"], ["/parametres/dsi", "Systèmes d’information"],
  ["/parametres/services", "Services"], ["/parametres/forfaits", "Forfaits"], ["/parametres/examens", "Examens labo"], ["/parametres/modeles-cr", "Modèles de comptes rendus"],
  ["/parametres/cloisonnement", "Cloisonnement et espaces"], ["/parametres/alertes", "Niveaux d'alerte"], ["/parametres/payeurs", "Organismes payeurs"], ["/parametres/tarification", "Tarification"], ["/parametres/tarifs", "Tarifs et gratuités"], ["/parametres/etablissements", "Établissements partenaires"], ["/parametres/unites", "Unités et lits"], ["/parametres/interoperabilite", "Interopérabilité"], ["/parametres/connecteurs", "Connecteurs nationaux"], ["/parametres/openhim", "OpenHIM"], ["/parametres/ia", "Intelligence artificielle"], ["/parametres/terminologies", "Terminologies"],
  ["/parametres/paiements", "Paiement mobile"], ["/parametres/messages", "Rappels SMS"], ["/parametres/rendez-vous-en-ligne", "Rendez-vous en ligne"], ["/parametres/whatsapp", "WhatsApp"], ["/parametres/import", "Reprise de données"], ["/parametres/appareils", "Appareils autorisés"], ["/parametres/conformite", "Conformité"], ["/parametres/sauvegardes", "Sauvegardes"], ["/parametres/supervision", "Supervision"],
];
export function SettingsNav() {
  const path = usePathname();
  return (
    <nav className="mb-6 flex flex-wrap gap-1 border-b border-line">
      {TABS.map(([href, label]) => (
        <Link key={href} href={href} className={`border-b-2 px-3 py-2 text-sm font-semibold ${path === href ? "border-primary text-primary" : "border-transparent text-muted hover:text-ink"}`}>{label}</Link>
      ))}
    </nav>
  );
}
