import Link from "next/link";
import { POLES } from "@/lib/ecosystem";
import { slugOf } from "@/lib/public-services";
import { servicePresentation } from "@/lib/service-catalog";
import { serviceSlug } from "@/lib/staff-login-path";

export const metadata = { title: "Prendre rendez-vous — Hôpital Excellence" };

const appointmentPoles = POLES.filter(({ key }) => ["medecine", "chirurgie", "mere", "plateau", "publique"].includes(key));

export default async function Page({ searchParams }: { searchParams: Promise<{ pole?: string; service?: string }> }) {
  const { pole, service: requested } = await searchParams;
  const slug = serviceSlug(requested);
  const service = slug ? await servicePresentation(slug) : null;
  const specialty = service && appointmentPoles.some(({ key }) => key === service.pole?.key) ? service : null;
  const patientPortal = "/portail?vue=rendez-vous" + (specialty ? `&service=${slug}` : "");
  const selected = appointmentPoles.find(({ key }) => key === pole);

  return (
    <>
      <section className="eco-hero">
        <div className="site-wrap">
          {specialty && <Link className="underline" href={`/bienvenue/services/${slug}`}>← {specialty.name}</Link>}
          <h1>{specialty ? `Préparer un rendez-vous en ${specialty.name.toLocaleLowerCase("fr")}` : "Prendre rendez-vous"}</h1>
          <p>{specialty ? "Les documents à préparer et les démarches pour une première visite ou un rendez-vous déjà prévu." : "Choisissez le service pour préparer votre visite, ou ouvrez l’espace patient pour consulter vos rendez-vous."}</p>
        </div>
      </section>
      <section className="section">
        <div className="site-wrap">
          {specialty && <div className="service-detail-grid mb-7">
            <article className="service-card">
              <h2>Préparer votre visite</h2>
              <ul className="service-list">
                <li>Une pièce d’identité et, si vous en avez un, votre numéro de dossier.</li>
                <li>Votre lettre d’orientation, vos comptes rendus et vos résultats d’examens utiles.</li>
                <li>Vos ordonnances ou la liste des traitements en cours.</li>
                <li>Les justificatifs de couverture demandés par l’accueil, le cas échéant.</li>
              </ul>
            </article>
            <aside className="service-card service-info">
              <h2>Venir au service</h2>
              <dl>
                {specialty.location && <><dt>Emplacement</dt><dd>{specialty.location}</dd></>}
                <dt>Horaires d’accueil</dt><dd className="whitespace-pre-line">{specialty.hours ?? "À confirmer auprès de l’accueil avant votre déplacement."}</dd>
                {specialty.contact && <><dt>Contact</dt><dd>{specialty.contact}</dd></>}
              </dl>
            </aside>
          </div>}
          <div className="grid gap-6 md:grid-cols-2">
            <article className="rounded-xl border p-5">
              <h2 className="text-2xl">Première visite ou accès manquant</h2>
              <p className="my-3">Le guichet d’accueil vous aide à identifier le service, créer votre dossier et vérifier les créneaux. Apportez votre lettre d’orientation si vous en avez une.</p>
              <Link className="btn btn-ink" href={specialty ? "/bienvenue/services/" + slug + "#horaires" : "/bienvenue#poles"}>{specialty ? "Voir l’accès au service" : "Repérer l’accueil et les services"}</Link>
            </article>
            <article className="rounded-xl border p-5">
              <h2 className="text-2xl">J’ai un numéro de dossier et un code</h2>
              <p className="my-3">Consultez vos rendez-vous et les créneaux disponibles. Pour une consultation déjà prévue, utilisez « Préparer ma consultation » dans votre espace patient.</p>
              <Link className="btn btn-ink" href={patientPortal}>Ouvrir mes rendez-vous</Link>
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
                    return <li key={service}><Link className="underline" href={`?service=${slugOf(service)}`}>{service}</Link></li>;
                  })}</ul>
                </>
              ) : !specialty && <p>Si vous hésitez, commencez par l’accueil général.</p>}
            </div>
          </div>
          <p className="mt-8">Pour une urgence, contactez votre service d’urgence local ou rendez-vous aux urgences.</p>
        </div>
      </section>
    </>
  );
}
