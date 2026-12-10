import Image from "next/image";
import Link from "next/link";
import { publishedServices } from "@/lib/service-catalog";
import { servicePhoto } from "@/lib/service-photos";
import { publicServices, slugOf, serviceHref } from "@/lib/public-services";
import { PoleMark } from "@/components/site/chrome";
import { JOURNEY, POLES } from "@/lib/ecosystem";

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

const featuredServices = ["neurologie", "ophtalmologie", "gynecologie-obstetrique-et-maternite"].flatMap((slug) => {
  const service = publicServices.get(slug);
  return service ? [{ slug, name: service.name }] : [];
});

const PROMISES = [
  { c: "#1F6FB2", title: "Un seul dossier", text: "Vos allergies, traitements et résultats vous suivent dans chaque service : vous n'avez pas à tout répéter." },
  { c: "#16855A", title: "Payer sans file", text: "Wave, Orange Money, carte ou espèces. La part de la CSU, de l'assurance ou de la gratuité est déduite d'office." },
  { c: "#D3362B", title: "Des soins vérifiés", text: "Bracelet scanné avant chaque médicament, alertes d'allergie et d'interaction, ordonnance vérifiable par QR." },
  { c: "#C2407D", title: "En wolof aussi", text: "La borne, l'écran d'appel et l'espace patient parlent français, wolof et anglais." },
  { c: "#0B7A7A", title: "Même sans réseau", text: "Les soins au lit et les visites à domicile continuent pendant une coupure, puis tout se synchronise." },
  { c: "#5A4AA6", title: "Vos données protégées", text: "Chaque consultation de votre dossier est tracée, et vous décidez du partage de vos données." },
];

export default async function Page() {
  const published = await publishedServices();
  const additions = published.filter(({ slug }) => !publicServices.has(slug));
  const displayNames = new Map(published.map(({ slug, name }) => [slug, name]));
  const urgent = POLES[0];
  const rows = POLES.filter((p) => DIRECTION[p.key]);
  return (
    <>
      <section className="hero hero-photographic">
        <div className="hero-photo-backdrop" aria-hidden>
          <Image src="/hopital/accueil.webp" alt="" fill unoptimized loading="eager" sizes="100vw" />
        </div>
        <div className="site-wrap hero-grid">
          <div>
            <h1>Bienvenue à l&apos;Hôpital Excellence</h1>
            <p className="hero-lead">Nous soignons chaque patient du premier rendez-vous jusqu&apos;au retour chez soi, avec un dossier unique partagé par toute l&apos;équipe.</p>
            <div className="hero-actions">
              <Link href="/premier-rendez-vous" className="btn service-primary">Prendre rendez-vous</Link>
              <Link href="#poles" className="btn service-secondary">Trouver un service</Link>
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

      <section className="section hospital-featured" aria-labelledby="featured-services">
        <div className="site-wrap">
          <div className="section-head"><h2 id="featured-services">Découvrir les services de soins</h2></div>
          <ul className="hospital-featured-grid">
            {featuredServices.map(({ slug, name }) => (
              <li key={slug}>
                <Link href={`/bienvenue/services/${slug}`} className="hospital-featured-link">
                  <div className="hospital-featured-image">
                    <Image src={servicePhoto(slug)} alt="" fill unoptimized sizes="(max-width: 660px) 100vw, 33vw" />
                  </div>
                  <span>{name}<span aria-hidden>→</span></span>
                </Link>
              </li>
            ))}
          </ul>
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
                <ul>{p.services.map((service) => {
                  const href = serviceHref(service);
                  return <li key={service}>{href ? <Link href={href}>{displayNames.get(slugOf(service)) ?? service}</Link> : service}</li>;
                })}</ul>
              </div>
            ))}
            {additions.length > 0 && <div className="dir-entry">
              <PoleMark letter="+" color="#318f9c" size={48} />
              <h3>Autres services</h3>
              <ul>{additions.map(({ slug, name }) => <li key={slug}><Link href={`/bienvenue/services/${slug}`}>{name}</Link></li>)}</ul>
            </div>}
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

    </>
  );
}
