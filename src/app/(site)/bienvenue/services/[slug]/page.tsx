import Link from "next/link";
import { notFound } from "next/navigation";
import { PoleMark } from "@/components/site/chrome";
import { ServiceHospitalHero } from "@/components/site/service-hospital-hero";
import { servicePresentation } from "@/lib/service-catalog";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props) {
  const service = await servicePresentation((await params).slug);
  if (!service) notFound();
  return { title: service.name, description: service.description };
}

export default async function Page({ params }: Props) {
  const { slug } = await params;
  const service = await servicePresentation(slug);
  if (!service) notFound();
  const { name, description, services, diagnostics, hours, head, location, contact, updatedAt, pole } = service;
  const urgent = service.departmentCode === "URG" || service.departmentCode === "URP";
  const photo = slug === "ophtalmologie" || slug === "neurologie" ? slug
    : pole?.key === "mere" ? "maternite"
    : service.departmentCode === "LAB" || service.departmentCode === "ANP" ? "laboratoire"
    : pole?.key === "admin" || pole?.key === "soutien" ? "accueil" : "consultation";
  const appointment = pole && ["medecine", "chirurgie", "mere", "plateau", "publique"].includes(pole.key);

  return (
    <>
      <ServiceHospitalHero title={name} description={description} color={pole?.color} photo={`/hopital/${photo}.webp`}
        icon={<PoleMark letter={pole?.letter ?? name[0]} color={pole?.color ?? "#318f9c"} size={84} />}
        breadcrumb={<><Link href="/bienvenue#poles">Pôles et services</Link>{pole && <> <span aria-hidden>/</span> {pole.name}</>}</>}>
        <div className="hero-actions">
          {appointment && <Link className="btn service-primary" href={`/premier-rendez-vous?service=${slug}`}>Préparer un rendez-vous</Link>}
          <a href="#horaires" className="btn service-secondary">Voir les horaires</a>
        </div>
      </ServiceHospitalHero>
      <section className="section">
        <div className="site-wrap service-detail-grid">
          <div className="service-stack">
            {services.length > 0 && <article className="service-card">
              <h2>Prestations</h2>
              <ul className="service-list">{services.map((item) => <li key={item}>{item}</li>)}</ul>
            </article>}
            {diagnostics.length > 0 && <article className="service-card">
              <h2>Motifs de consultation et diagnostics</h2>
              <ul className="service-list">{diagnostics.map((item) => <li key={item}>{item}</li>)}</ul>
              <p className="service-muted">L’équipe détermine les examens adaptés lors de la consultation.</p>
            </article>}
          </div>
          <aside className="service-card service-info" id="horaires">
            <h2>Informations pratiques</h2>
            <dl>
              <dt>Horaires d’accueil</dt><dd className="whitespace-pre-line">{hours ?? "Horaires à confirmer auprès de l’accueil avant votre déplacement."}</dd>
              {location && <><dt>Emplacement</dt><dd>{location}</dd></>}
              {contact && <><dt>Contact du service</dt><dd>{contact}</dd></>}
              <dt>Responsable du service</dt><dd>{head ?? "Nom en attente de publication."}</dd>
              {updatedAt && <><dt>Dernière mise à jour</dt><dd>{new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeZone: "Africa/Dakar" }).format(new Date(updatedAt))}</dd></>}
            </dl>
            {urgent && <p className="service-muted">En cas d’urgence, contactez le service d’urgence local ou présentez-vous à l’entrée des urgences.</p>}
          </aside>
        </div>
      </section>
    </>
  );
}
