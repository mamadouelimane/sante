import Link from "next/link";
import { PoleMark } from "@/components/site/chrome";
import { HOSPITAL, JOURNEY, MODULES, POLES } from "@/lib/ecosystem";

export const metadata = {
  title: { absolute: "Hôpital Excellence — Soigner chaque patient, de l'accueil au retour chez soi" },
  description: "Hôpital Excellence : 60 services en 8 pôles, un dossier unique par patient, rendez-vous en ligne, paiement mobile et suivi à domicile. Établissement de démonstration de Gravity Santé.",
};

// Flèches du panneau d'orientation (rotation en degrés : 0 = tout droit)
function Arrow({ deg }: { deg: number }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden style={{ transform: `rotate(${deg}deg)` }}>
      <path d="M12 3 4 11h5v10h6V11h5z" fill="currentColor" />
    </svg>
  );
}
const DIRECTION: Record<string, [number, string]> = {
  medecine: [-90, "à gauche"], chirurgie: [-45, "à gauche"], mere: [0, "tout droit"], plateau: [90, "à droite"],
  publique: [45, "à droite"], admin: [0, "tout droit, 1er étage"],
};

const DOORS = [
  { c: "#C2407D", title: "Je suis patient", text: "Mes rendez-vous, mes résultats, mes ordonnances et mes factures, avec paiement par Wave ou Orange Money.", cta: "Ouvrir mon espace", href: "/portail" },
  { c: "#12324A", title: "Je suis soignant ou agent", text: "Le dossier du patient, les soins, la pharmacie, la caisse et la gestion, selon votre métier.", cta: "Choisir mon service", href: "/acces" },
  { c: "#0B7A7A", title: "Je suis agent communautaire", text: "Mes visites à domicile, même sans réseau, et les références vers l'hôpital.", cta: "Ouvrir l'application", href: "/asc" },
  { c: "#9A6500", title: "Je découvre la plateforme", text: "Les 12 applications métier et les parcours de chaque profession, en un coup d'œil.", cta: "Voir les modules", href: "/modules" },
];

const PROMISES = [
  { c: "#1F6FB2", title: "Un seul dossier", text: "Vos allergies, traitements et résultats vous suivent dans chaque service : vous n'avez pas à tout répéter." },
  { c: "#16855A", title: "Payer sans file", text: "Wave, Orange Money, carte ou espèces. La part de la CSU, de l'assurance ou de la gratuité est déduite d'office." },
  { c: "#D3362B", title: "Des soins vérifiés", text: "Bracelet scanné avant chaque médicament, alertes d'allergie et d'interaction, ordonnance vérifiable par QR." },
  { c: "#C2407D", title: "En wolof aussi", text: "La borne, l'écran d'appel et l'espace patient parlent français, wolof et anglais." },
  { c: "#0B7A7A", title: "Même sans réseau", text: "Les soins au lit et les visites à domicile continuent pendant une coupure, puis tout se synchronise." },
  { c: "#5A4AA6", title: "Vos données protégées", text: "Chaque consultation de votre dossier est tracée, et vous décidez du partage de vos données." },
];

export default function Page() {
  const urgent = POLES[0];
  const rows = POLES.filter((p) => DIRECTION[p.key]);
  return (
    <>
      <section className="hero">
        <div className="site-wrap hero-grid">
          <div>
            <h1>Bienvenue à l&apos;Hôpital Excellence</h1>
            <p className="hero-lead">Nous soignons chaque patient du premier rendez-vous jusqu&apos;au retour chez soi, avec un dossier unique partagé par toute l&apos;équipe.</p>
            <div className="hero-actions">
              <Link href="/premier-rendez-vous" className="btn btn-ink">Prendre rendez-vous</Link>
              <Link href="#poles" className="btn btn-line">Trouver un service</Link>
            </div>
            <p className="hero-facts"><strong>60 services</strong> répartis en <strong>8 pôles</strong>, <strong>29 unités</strong> d&apos;hospitalisation et des urgences ouvertes jour et nuit.</p>
          </div>

          <div className="signboard" role="img" aria-label="Panneau d'orientation de l'hôpital : urgences ouvertes 24 h sur 24 et direction de chaque pôle">
            <div className="sign-row sign-row-urgent" style={{ "--i": 0 } as React.CSSProperties}>
              <PoleMark letter={urgent.letter} color="#ffffff22" size={44} />
              <span><b>Urgences adultes et enfants</b><small>Ouvertes 24 h sur 24, entrée Est</small></span>
              <Arrow deg={90} />
            </div>
            {rows.map((p, i) => (
              <div key={p.key} className="sign-row" style={{ "--i": i + 1 } as React.CSSProperties}>
                <PoleMark letter={p.letter} color={p.color} size={44} />
                <span><b>{p.name}</b><small>{p.where}</small></span>
                <Arrow deg={DIRECTION[p.key][0]} />
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="section" style={{ paddingTop: 0 }} aria-labelledby="portes">
        <div className="site-wrap">
          <div className="section-head"><h2 id="portes">Par où voulez-vous entrer ?</h2></div>
          <div className="doors">
            {DOORS.map((d) => (
              <Link key={d.title} href={d.href} className="door" style={{ "--c": d.c } as React.CSSProperties}>
                <h3>{d.title}</h3>
                <p>{d.text}</p>
                <span>{d.cta}</span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section id="parcours" className="section journey" aria-labelledby="parcours-titre">
        <div className="site-wrap">
          <div className="section-head">
            <h2 id="parcours-titre">Suivez la ligne : votre parcours à l&apos;hôpital</h2>
            <p>Comme la ligne tracée au sol dans nos couloirs, chaque étape mène à la suivante, et votre dossier vous accompagne de bout en bout.</p>
          </div>
          <ol className="floorline">
            {JOURNEY.map((s) => <li key={s.title}><h3>{s.title}</h3><p>{s.text}</p></li>)}
          </ol>
        </div>
      </section>

      <section id="poles" className="section directory" aria-labelledby="poles-titre">
        <div className="site-wrap">
          <div className="section-head">
            <h2 id="poles-titre">Nos pôles et nos services</h2>
            <p>Chaque pôle a sa couleur et sa lettre, reprises sur les panneaux, les bracelets et les tickets : suivez-les pour vous orienter.</p>
          </div>
          <div className="dir-grid">
            {POLES.map((p) => (
              <div key={p.key} className="dir-entry">
                <PoleMark letter={p.letter} color={p.color} size={48} />
                <h3>{p.name}</h3>
                <p className="where">{p.where}, {p.services.length} services</p>
                <ul>{p.services.map((s) => <li key={s}>{s}</li>)}</ul>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="section" aria-labelledby="engagements">
        <div className="site-wrap">
          <div className="section-head"><h2 id="engagements">Ce que vous pouvez attendre de nous</h2></div>
          <div className="promises">
            {PROMISES.map((p) => (
              <div key={p.title}>
                <h3><span aria-hidden className="pole-mark" style={{ background: p.c, width: 12, height: 12, borderRadius: 3 }} />{p.title}</h3>
                <p>{p.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="section" style={{ paddingTop: 0 }}>
        <div className="site-wrap">
          <div className="cta-band">
            <div>
              <h2>Professionnels de santé : {MODULES.length} applications, un seul hôpital</h2>
              <p>De l&apos;accueil au pilotage, chaque métier de l&apos;{HOSPITAL.name} a son application, reliée au même dossier patient.</p>
            </div>
            <div className="hero-actions" style={{ marginTop: 0 }}>
              <Link href="/modules" className="btn btn-ink">Découvrir les modules</Link>
              <Link href="/connexion" className="btn btn-line">Se connecter</Link>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
