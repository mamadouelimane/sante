import Link from "next/link";
import { ServicePicto } from "@/components/site/service-picto";
import { DOOR, DOOR_GROUPS, DOORS } from "@/lib/service-doors";
import { WS } from "@/lib/workspaces";

export const metadata = {
  title: { absolute: "Accès du personnel — Hôpital Excellence" },
  description: "Choisissez votre service et connectez-vous : chaque agent arrive sur sa file de travail et ne voit que ce qui concerne son service.",
};

export default function Page() {
  const admin = DOOR.get("administration")!;
  return (
    <>
      <section className="acc-hero">
        <div className="site-wrap acc-hero-grid">
          <div>
            <h1>Accès du personnel</h1>
            <p className="acc-hero-lead">Choisissez votre service. Après la connexion, vous arrivez sur votre file de travail et vous ne voyez que ce qui concerne votre service.</p>
          </div>
          <Link href="/acces/administration" className="acc-admin" data-door="administration">
            <ServicePicto d={admin.picto} color="#ffffff22" size={52} />
            <span>
              <b>Administrateur</b>
              <small>Un compte administrateur ouvre les {DOORS.length} espaces et passe de l&apos;un à l&apos;autre sans se reconnecter.</small>
            </span>
            <span className="acc-admin-go">Se connecter</span>
          </Link>
        </div>
      </section>

      {DOOR_GROUPS.map((g) => (
        <section key={g.key} className="acc-group" aria-labelledby={`g-${g.key}`}>
          <div className="site-wrap">
            <div className="acc-group-head">
              <h2 id={`g-${g.key}`}>{g.label}</h2>
              <p>{g.text}</p>
            </div>
            <ul className="acc-doors">
              {DOORS.filter((d) => d.group === g.key && d.key !== "administration").map((d) => (
                <li key={d.key}>
                  <Link href={`/acces/${d.key}`} className="acc-door" style={{ "--c": d.color, "--t": d.tint } as React.CSSProperties} data-door={d.key}>
                    <ServicePicto d={d.picto} color={d.color} size={48} />
                    <h3>{WS.get(d.key)!.label}</h3>
                    <p>{d.lead}</p>
                    <span className="acc-door-go">Ouvrir l&apos;espace {WS.get(d.key)!.short}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </section>
      ))}

      <section className="acc-trust">
        <div className="site-wrap acc-trust-grid">
          <div><h2>Chacun voit son service</h2><p>Le cloisonnement est appliqué par la base de données elle-même, pas seulement par l&apos;écran : un dossier hors de votre service n&apos;est pas transmis.</p></div>
          <div><h2>Chaque accès est tracé</h2><p>L&apos;ouverture d&apos;un dossier est enregistrée. En cas d&apos;urgence, l&apos;accès exceptionnel demande un motif et reste à la revue de l&apos;administration.</p></div>
          <div><h2>Comptes protégés</h2><p>Après cinq essais manqués, le compte est bloqué quelques minutes. La double authentification peut être exigée pour tout l&apos;établissement.</p></div>
        </div>
      </section>
    </>
  );
}
