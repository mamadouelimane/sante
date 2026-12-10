import Link from "next/link";
import { POLES } from "@/lib/ecosystem";
import { serviceHref } from "@/lib/public-services";

export const metadata = { title: "Prendre rendez-vous — Hôpital Excellence" };

const appointmentPoles = POLES.filter(({ key }) => ["medecine", "chirurgie", "mere", "plateau", "publique"].includes(key));

export default async function Page({ searchParams }: { searchParams: Promise<{ pole?: string }> }) {
  const { pole } = await searchParams;
  const selected = appointmentPoles.find(({ key }) => key === pole);

  return (
    <>
      <section className="eco-hero">
        <div className="site-wrap">
          <h1>Prendre rendez-vous</h1>
          <p>Choisissez le service recherché ou passez par l’espace patient si vous avez déjà votre code d’accès.</p>
        </div>
      </section>
      <section className="section">
        <div className="site-wrap">
          <div className="grid gap-6 md:grid-cols-2">
            <article className="rounded-xl border p-5">
              <h2 className="text-2xl">Première visite ou accès manquant</h2>
              <p className="my-3">Le guichet d’accueil vous aide à identifier le service, créer votre dossier et vérifier les créneaux. Apportez votre lettre d’orientation si vous en avez une.</p>
              <Link className="btn btn-ink" href="/bienvenue#poles">Repérer l’accueil et les services</Link>
            </article>
            <article className="rounded-xl border p-5">
              <h2 className="text-2xl">J’ai un numéro de dossier et un code</h2>
              <p className="my-3">Consultez les rendez-vous et les créneaux disponibles depuis votre espace patient.</p>
              <Link className="btn btn-ink" href="/portail?vue=rendez-vous">Ouvrir mes rendez-vous</Link>
            </article>
          </div>
          <div className="mt-8">
            <h2 className="text-2xl">Trouver un service</h2>
            <nav aria-label="Pôles de soins" className="my-4 flex flex-wrap gap-3">
              {appointmentPoles.map((item) => (
                <Link key={item.key} href={`?pole=${item.key}#services`}
                  aria-current={selected?.key === item.key ? "page" : undefined} className="underline">{item.name}</Link>
              ))}
            </nav>
            <div id="services">
              {selected ? (
                <>
                  <h3 className="text-xl">{selected.name} — {selected.where}</h3>
                  <ul className="mt-2 list-disc space-y-1 pl-5">{selected.services.map((service) => {
                    const href = serviceHref(service);
                    return <li key={service}>{href ? <Link className="underline" href={href}>{service}</Link> : service}</li>;
                  })}</ul>
                </>
              ) : <p>Si vous hésitez, commencez par l’accueil général.</p>}
            </div>
          </div>
          <p className="mt-8">Pour une urgence, contactez votre service d’urgence local ou rendez-vous aux urgences.</p>
        </div>
      </section>
    </>
  );
}
