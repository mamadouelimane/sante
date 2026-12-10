import Link from "next/link";
import { notFound } from "next/navigation";
import { PoleMark } from "@/components/site/chrome";
import { ServiceHospitalHero } from "@/components/site/service-hospital-hero";
import { StaffServiceEntry } from "@/components/site/staff-service-entry";
import { servicePhoto } from "@/lib/service-photos";
import { serviceLanding } from "@/lib/service-catalog";
import { workspaceForDepartment } from "@/lib/service-workspaces";
import { DOOR } from "@/lib/service-doors";

export default async function Page({ params, searchParams }: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ erreur?: string; min?: string }>;
}) {
  const { slug } = await params;
  const [service, { erreur, min }] = await Promise.all([serviceLanding(slug), searchParams]);
  if (!service) notFound();
  const { name, mission, services, pole, departmentCode } = service;
  const door = DOOR.get(workspaceForDepartment(departmentCode));
  return <>
    <ServiceHospitalHero title={name} description={mission} color={pole?.color} photo={servicePhoto(slug)}
      icon={<PoleMark letter={pole?.letter ?? name[0]} color={pole?.color ?? "#318f9c"} size={84} />}
      breadcrumb={<><Link href="/espace-professionnel">Espace professionnel</Link> <span aria-hidden>/</span> {pole?.name ?? "Services"}</>}>
      <div className="hero-actions"><a className="btn service-primary" href="#connexion">Accéder au service</a></div>
    </ServiceHospitalHero>
    <section className="section">
      <div className="site-wrap service-detail-grid">
        <div className="service-stack">
          {services.length > 0 && <article className="service-card"><h2>Activités du service</h2>
            <ul className="service-list">{services.map((item) => <li key={item}>{item}</li>)}</ul>
          </article>}
          {door && <article className="service-card"><h2>Qui peut accéder au service</h2>
            <p>{door.who}. Le compte doit être rattaché au service ou disposer d’une habilitation de direction ou d’administration.</p>
          </article>}
        </div>
        <StaffServiceEntry service={slug} error={erreur} minutes={min} />
      </div>
    </section>
  </>;
}
