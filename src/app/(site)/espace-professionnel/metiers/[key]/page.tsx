import Link from "next/link";
import { notFound } from "next/navigation";
import { ServicePicto } from "@/components/site/service-picto";
import { ServiceHospitalHero } from "@/components/site/service-hospital-hero";
import { StaffServiceEntry } from "@/components/site/staff-service-entry";
import { DOOR } from "@/lib/service-doors";
import { WS, type WorkspaceKey } from "@/lib/workspaces";

export default async function Page({ params, searchParams }: {
  params: Promise<{ key: string }>;
  searchParams: Promise<{ erreur?: string; min?: string }>;
}) {
  const [{ key }, { erreur, min }] = await Promise.all([params, searchParams]);
  const workspace = WS.get(key as WorkspaceKey);
  const door = DOOR.get(key as WorkspaceKey);
  if (!workspace || !door) notFound();
  return <>
    <ServiceHospitalHero title={workspace.label} description={door.lead} color={door.color}
      icon={<ServicePicto d={door.picto} color={door.color} size={84} />}
      breadcrumb={<Link href="/espace-professionnel#metiers">Espaces par métier</Link>}>
      <div className="hero-actions"><a className="btn service-primary" href="#connexion">Ouvrir la connexion</a></div>
    </ServiceHospitalHero>
    <section className="section">
      <div className="site-wrap service-detail-grid">
        <article className="service-card">
          <h2>Votre journée de travail</h2>
          <ul className="service-list">{door.finds.map((item) => <li key={item}>{item}</li>)}</ul>
          <p className="service-muted">{door.who}.</p>
        </article>
        <StaffServiceEntry workspace={key} error={erreur} minutes={min} />
      </div>
    </section>
  </>;
}
