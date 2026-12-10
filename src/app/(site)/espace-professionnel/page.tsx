import Link from "next/link";
import { POLES } from "@/lib/ecosystem";
import { publishedServices } from "@/lib/service-catalog";
import { publicServices, slugOf } from "@/lib/public-services";
import { DOORS, DOOR_GROUPS } from "@/lib/service-doors";
import { WS } from "@/lib/workspaces";
import { ServicePicto } from "@/components/site/service-picto";
import { createClient } from "@/lib/supabase/server";

export const metadata = {
  title: "Espace professionnel — Hôpital Excellence",
  robots: { index: false, follow: false },
};

export default async function Page() {
  const supabase = await createClient();
  const [{ data: { user } }, published] = await Promise.all([supabase.auth.getUser(), publishedServices()]);
  const additions = published.filter((service) => !publicServices.has(service.slug));
  const displayNames = new Map(published.map((service) => [service.slug, service.name]));

  return (
    <>
    <section className="acc-hero">
      <div className="site-wrap">
        <h1>Espace professionnel</h1>
        <p className="acc-hero-lead">Choisissez un service ou un espace métier pour retrouver vos outils de travail.</p>
        <div className="hero-actions">
          <Link href={user ? "/espace" : "/connexion"} className="btn service-primary">
            {user ? "Ouvrir mon espace professionnel" : "Se connecter"}
          </Link>
          <a href="#services" className="btn service-secondary">Voir les départements</a>
        </div>
      </div>
    </section>
    <section className="section" id="services">
      <div className="site-wrap">
        <div className="section-head"><h2>Services et départements</h2></div>
        <div className="staff-directory">
          {POLES.map((pole) => (
            <article className="service-card" key={pole.key} style={{ borderTopColor: pole.color }}>
              <h3>{pole.name}</h3>
              <ul>{pole.services.map((name) => {
                const slug = slugOf(name);
                return <li key={slug}><Link href={`/espace-professionnel/services/${slug}`}>{displayNames.get(slug) ?? name}</Link></li>;
              })}</ul>
            </article>
          ))}
          {additions.length > 0 && <article className="service-card"><h3>Autres services</h3><ul>
            {additions.map(({ slug, name }) => <li key={slug}><Link href={`/espace-professionnel/services/${slug}`}>{name}</Link></li>)}
          </ul></article>}
        </div>
      </div>
    </section>
    <section className="section bg-white" id="metiers">
      <div className="site-wrap">
        <div className="section-head"><h2>Espaces par métier</h2></div>
        {DOOR_GROUPS.map((group) => <div key={group.key} className="staff-missions">
          <h3>{group.label}</h3>
          <ul className="acc-doors">{DOORS.filter((door) => door.group === group.key).map((door) => <li key={door.key}>
            <Link href={`/espace-professionnel/metiers/${door.key}`} className="staff-door">
              <ServicePicto d={door.picto} color={door.color} size={44} />
              <div><b>{WS.get(door.key)?.label}</b><p>{door.lead}</p></div>
            </Link>
          </li>)}</ul>
        </div>)}
      </div>
    </section>
    </>
  );
}
