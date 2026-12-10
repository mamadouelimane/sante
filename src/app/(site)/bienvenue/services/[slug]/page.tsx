import Link from "next/link";
import { notFound } from "next/navigation";
import { PoleMark } from "@/components/site/chrome";
import { publicServices } from "@/lib/public-services";

type Props = { params: Promise<{ slug: string }> };

export const dynamicParams = false;

export function generateStaticParams() {
  return Array.from(publicServices.keys(), (slug) => ({ slug }));
}

export async function generateMetadata({ params }: Props) {
  const { slug } = await params;
  const service = publicServices.get(slug);
  if (!service) notFound();
  return { title: service.name, description: service.description };
}

export default async function Page({ params }: Props) {
  const { slug } = await params;
  const service = publicServices.get(slug);
  if (!service) notFound();
  const { name, pole, description, services, head } = service;
  const emergency = pole.key === "urgences";

  return (
    <>
      <section className="eco-hero">
        <div className="site-wrap">
          <nav aria-label="Fil d’Ariane">
            <Link href="/bienvenue#poles" className="underline">Pôles et services</Link>
            <span aria-hidden> / </span>{pole.name}
          </nav>
          <div className="mt-5 flex items-center gap-4">
            <PoleMark letter={pole.letter} color={pole.color} size={48} />
            <h1>{name}</h1>
          </div>
          <p className="mt-4">{description}</p>
        </div>
      </section>
      <section className="section">
        <div className="site-wrap grid gap-8 md:grid-cols-2">
          <div>
            <h2 className="text-3xl">Prestations</h2>
            <ul className="mt-4 list-disc space-y-2 pl-5">
              {services.map((item) => <li key={item}>{item}</li>)}
            </ul>
          </div>
          <div className="rounded-xl border bg-white p-6">
            <h2 className="text-2xl">Responsable du service</h2>
            <p className="mt-2">{head ?? "Nom en attente de publication."}</p>
            <h2 className="mt-6 text-2xl">Où nous trouver</h2>
            <p className="mt-2">{pole.where}</p>
            <div className="hero-actions">
              {emergency ? <p>En cas d’urgence, contactez votre service d’urgence local ou présentez-vous à l’entrée des urgences.</p>
                : <Link href={`/premier-rendez-vous?pole=${pole.key}#services`} className="btn btn-ink">Préparer un rendez-vous</Link>}
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
