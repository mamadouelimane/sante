import Link from "next/link";
import { PoleMark } from "@/components/site/chrome";
import { CONNECTED, HOSPITAL, POLES, MODULES, NEXT, PATHS, PATH_COUNT, poleOf } from "@/lib/ecosystem";

export const metadata = {
  title: { absolute: "Écosystème numérique — Hôpital Excellence" },
  description: "Les 12 applications métier de l'Hôpital Excellence et les parcours de chaque profession, sur la plateforme Gravity Santé.",
};

const SPACES = [
  { c: "#1F6FB2", title: "Espace professionnels", text: "Accès du personnel : soignants, accueil, caisse, pharmacie, gestion et direction.", href: "/connexion" },
  { c: "#C2407D", title: "Espace patient", text: "Résultats, ordonnances, factures et rendez-vous, sans se déplacer.", href: "/portail" },
  { c: "#0B7A7A", title: "Agents communautaires", text: "Visites à domicile hors ligne, activées par un code remis par l'infirmier.", href: "/asc" },
  { c: "#16855A", title: "État du service", text: "Disponibilité de la plateforme, consultable par tous, sans compte.", href: "/etat" },
];

const style = (c: string) => ({ "--c": c }) as React.CSSProperties;

export default async function Page({ searchParams }: { searchParams: Promise<{ vue?: string }> }) {
  const vue = (await searchParams).vue === "parcours" ? "parcours" : "modules";
  return (
    <>
      <section className="eco-hero">
        <div className="site-wrap eco-hero-grid">
          <div>
            <h1>L&apos;écosystème numérique de l&apos;{HOSPITAL.name}</h1>
            <p>Tous les modules de l&apos;hôpital, classés par ce que chaque métier a à faire. Parcourez-les par application, ou par parcours si vous cherchez une tâche précise.</p>
          </div>
          <ul className="eco-poles" aria-label="Les 8 pôles">
            {POLES.map((p) => <li key={p.key}><PoleMark letter={p.letter} color={p.color} size={30} />{p.name}</li>)}
          </ul>
        </div>
      </section>

      <div className="site-wrap">
        <nav aria-label="Espaces d'accès" className="spaces">
          {SPACES.map((s) => (
            <Link key={s.title} href={s.href} className="space" style={style(s.c)}>
              <h2>{s.title}</h2>
              <p>{s.text}</p>
              <code>{s.href}</code>
            </Link>
          ))}
        </nav>

        <div className="mode">
          <div>
            <h2>{vue === "modules" ? `Les ${MODULES.length} applications métier` : `Panorama des ${PATH_COUNT} parcours`}</h2>
            <p>{vue === "modules"
              ? "Chaque application sert un ou plusieurs métiers et partage le même dossier patient, les mêmes droits d'accès et le même journal d'audit."
              : "Les tâches de chaque profession, classées par intention. Un clic ouvre directement l'écran, après connexion."}</p>
          </div>
          <div className="mode-switch" role="group" aria-label="Mode d'exploration">
            <Link href="/modules" aria-current={vue === "modules" ? "page" : undefined}>Par application</Link>
            <Link href="/modules?vue=parcours" aria-current={vue === "parcours" ? "page" : undefined}>Par parcours</Link>
          </div>
        </div>

        {vue === "modules" ? (
          <>
            <div className="modules">
              {MODULES.map((m) => {
                const p = poleOf(m.pole);
                return (
                  <article key={m.code} className="module" style={style(p.color)} data-module={m.code}>
                    <div className="module-top"><PoleMark letter={p.letter} color={p.color} size={34} /><span className="module-code">{m.code}</span></div>
                    <h3>{m.title}</h3>
                    <p className="sub">{m.subtitle}</p>
                    <p className="txt">{m.text}</p>
                    <ul aria-label={`Écrans de ${m.title}`}>{m.parts.map(([href, label]) => <li key={href}><Link href={href}>{label}</Link></li>)}</ul>
                    <Link href={m.href} className="open">Ouvrir le module</Link>
                  </article>
                );
              })}
            </div>

            <section className="section" style={{ paddingBottom: 40 }} aria-labelledby="connecte">
              <div className="section-head"><h2 id="connecte">Au-delà des murs de l&apos;hôpital</h2><p>Ce qui relie l&apos;hôpital aux patients, aux agents communautaires et au système national.</p></div>
              <div className="connected">
                {CONNECTED.map((c) => <Link key={c.title} href={c.href}><h3>{c.title}</h3><p>{c.text}</p></Link>)}
              </div>
            </section>

            {NEXT.length > 0 && <section className="section" style={{ paddingTop: 24 }} aria-labelledby="bientot">
              <div className="section-head"><h2 id="bientot">En préparation</h2><p>Les prochaines étapes de la feuille de route.</p></div>
              <div className="soon">{NEXT.map((n) => <div key={n.title}><h3>{n.title}</h3><p>{n.text}</p></div>)}</div>
            </section>}
          </>
        ) : (
          <div className="paths" style={{ paddingBottom: 88 }}>
            {PATHS.map((g) => {
              const p = poleOf(g.pole);
              return (
                <section key={g.verb} className="path-group" style={style(p.color)} data-parcours={g.verb}>
                  <h3><PoleMark letter={p.letter} color={p.color} size={30} />{g.verb}<small>{g.items.length} parcours</small></h3>
                  <ul>{g.items.map(([t, href, who]) => <li key={t}><Link href={href}><span>{t}</span><span>{who}</span></Link></li>)}</ul>
                </section>
              );
            })}
          </div>
        )}
      </div>
    </>
  );
}
