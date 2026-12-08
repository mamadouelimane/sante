import Link from "next/link";
import { HOSPITAL, POLES } from "@/lib/ecosystem";

/** Pictogramme de pôle : carré de couleur et lettre, comme sur les panneaux d'orientation. */
export function PoleMark({ letter, color, size = 40 }: { letter: string; color: string; size?: number }) {
  return (
    <span aria-hidden className="pole-mark" style={{ background: color, width: size, height: size, fontSize: size * 0.58 }}>{letter}</span>
  );
}

export function Logo() {
  return (
    <Link href="/bienvenue" className="site-logo" title={`${HOSPITAL.name}, accueil`}>
      <svg viewBox="0 0 40 40" width="40" height="40" aria-hidden>
        <rect width="40" height="40" rx="9" fill="#12324A" />
        <path d="M16 8h8v8h8v8h-8v8h-8v-8H8v-8h8z" fill="#fff" />
        <circle cx="20" cy="20" r="3.2" fill="#D3362B" />
      </svg>
      <span><b>Hôpital Excellence</b><small>Gravity Santé</small></span>
    </Link>
  );
}

export function SiteHeader() {
  return (
    <header className="site-header">
      <a href="#contenu" className="skip">Aller au contenu</a>
      <div className="site-wrap site-header-row">
        <Logo />
        <nav aria-label="Navigation principale" className="site-nav">
          <Link href="/bienvenue#poles">Pôles et services</Link>
          <Link href="/bienvenue#parcours">Votre parcours</Link>
          <Link href="/modules">Modules</Link>
          <Link href="/portail">Espace patient</Link>
        </nav>
        <Link href="/acces" className="btn btn-ink">Espace professionnels</Link>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="site-wrap site-footer-grid">
        <div>
          <Logo />
          <p className="muted-inv">{HOSPITAL.tagline}. Un seul dossier par patient, partagé entre tous les services, de l&apos;accueil au suivi à domicile.</p>
        </div>
        <div>
          <h2>Patients</h2>
          <ul>
            <li><Link href="/portail">Mon espace patient</Link></li>
            <li><Link href="/premier-rendez-vous">Prendre rendez-vous</Link></li>
            <li><Link href="/bienvenue#parcours">Votre parcours à l&apos;hôpital</Link></li>
          </ul>
        </div>
        <div>
          <h2>Professionnels</h2>
          <ul>
            <li><Link href="/acces">Accès par service</Link></li>
            <li><Link href="/connexion">Se connecter</Link></li>
            <li><Link href="/modules">Les modules</Link></li>
            <li><Link href="/modules?vue=parcours">Les parcours métier</Link></li>
            <li><Link href="/asc">Agents communautaires</Link></li>
            <li><Link href="/etat">État du service</Link></li>
          </ul>
        </div>
        <div>
          <h2>Pôles</h2>
          <ul className="footer-poles">
            {POLES.map((p) => <li key={p.key}><PoleMark letter={p.letter} color={p.color} size={20} /> {p.name}</li>)}
          </ul>
        </div>
      </div>
    </footer>
  );
}
