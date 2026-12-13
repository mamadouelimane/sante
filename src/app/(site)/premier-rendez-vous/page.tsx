import Link from "next/link";
import { POLES } from "@/lib/ecosystem";
import { publicServices, slugOf } from "@/lib/public-services";
import { publishedServices, servicePresentation } from "@/lib/service-catalog";
import { serviceSlug } from "@/lib/staff-login-path";

import { requestFirstVisit } from "./actions";

export const metadata = { title: "Prendre rendez-vous — Hôpital Excellence" };

const appointmentPoles = POLES.filter(({ key }) => ["medecine", "chirurgie", "mere", "plateau", "publique"].includes(key));

export default async function Page({ searchParams }: { searchParams: Promise<{ pole?: string; service?: string; demande?: string }> }) {
  const { pole, service: requested, demande } = await searchParams;
  const slug = serviceSlug(requested);
  const [service, publications] = await Promise.all([slug ? servicePresentation(slug) : null, publishedServices()]);
  const names = new Map(publications.map((entry) => [entry.slug, entry.name]));
  const additional = publications.filter((entry) => !publicServices.has(entry.slug));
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
            <article id="preparer-visite" className="service-card scroll-mt-20">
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
            <article id="premiere-visite" className="scroll-mt-20 rounded-xl border p-5">
              <h2 className="text-2xl">Première visite ou accès manquant</h2>
              <p className="my-3">L’assistant recueille votre demande. Le secrétariat du service ou l’accueil vous rappelle pour convenir d’un créneau et confirmer le rendez-vous.</p>
              {demande === "recue" ? (
                <p role="status" className="rounded-lg border p-4 font-semibold">Demande enregistrée. Attendez l’appel du secrétariat ou de l’accueil avant de vous déplacer.</p>
              ) : (
                <form action={requestFirstVisit} className="grid gap-3">
                  {demande && <p role="alert">{demande === "champs" ? "Vérifiez le numéro, le service et l’accord de rappel." : demande === "limite" ? "La limite de demandes est atteinte. Contactez l’accueil si vous avez besoin d’aide." : "L’envoi a échoué. Réessayez ou contactez l’accueil."}</p>}
                  <label className="grid gap-1">1. Quel service souhaitez-vous joindre ?
                    <select name="service" defaultValue={slug && service ? slug : "accueil-central"} className="rounded border p-2">
                      <option value="accueil-central">Je ne sais pas encore · Accueil central</option>
                      {POLES.map((item) => (
                        <optgroup key={item.key} label={item.name}>
                          {[...publicServices].filter(([, entry]) => entry.pole.key === item.key).map(([key, entry]) => (
                            <option key={key} value={key}>{names.get(key) ?? entry.name}</option>
                          ))}
                        </optgroup>
                      ))}
                      {additional.length > 0 && <optgroup label="Autres services publiés">
                        {additional.map((entry) => <option key={entry.slug} value={entry.slug}>{entry.name}</option>)}
                      </optgroup>}
                    </select>
                  </label>
                  <label className="grid gap-1">2. À quel numéro peut-on vous rappeler ?
                    <input required type="tel" name="phone" maxLength={28} autoComplete="tel" placeholder="+221 77 000 00 00" className="rounded border p-2" />
                  </label>
                  <label className="grid gap-1">3. Quand êtes-vous joignable ?
                    <select name="availability" className="rounded border p-2">
                      <option value="any">Indifférent</option>
                      <option value="morning">De préférence le matin</option>
                      <option value="afternoon">De préférence l’après-midi</option>
                    </select>
                  </label>
                  <div hidden><label>Site web <input name="website" tabIndex={-1} autoComplete="off" /></label></div>
                  <label className="flex items-start gap-2"><input type="checkbox" name="consent" required className="mt-1" /> J’accepte que le secrétariat utilise ce numéro pour me rappeler au sujet de ma demande.</label>
                  <button className="btn btn-ink justify-self-start">Demander un rappel</button>
                </form>
              )}
              <p className="mt-4 text-sm">Pour une urgence, contactez les urgences. Pour préparer votre venue, emportez votre lettre d’orientation si vous en avez une.</p>
              <Link className="mt-2 inline-block underline" href={specialty ? "/bienvenue/services/" + slug + "#horaires" : "/bienvenue#poles"}>{specialty ? "Voir l’accès au service" : "Repérer l’accueil et les services"}</Link>
            </article>
            <article id={specialty ? undefined : "preparer-visite"} className="scroll-mt-20 rounded-xl border p-5">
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
