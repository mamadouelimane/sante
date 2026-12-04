import "@fontsource/barlow/400.css";
import "@fontsource/barlow/500.css";
import "@fontsource/barlow/600.css";
import "@fontsource/barlow-condensed/600.css";
import "@fontsource/barlow-condensed/700.css";
import "./site.css";
import { SiteFooter, SiteHeader } from "@/components/site/chrome";

/** Site public de l'Hôpital Excellence : page d'accueil et écosystème des modules. */
export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="site">
      <p className="site-demo">Établissement de démonstration : les informations et les chiffres présentés sont fictifs.</p>
      <SiteHeader />
      <main id="contenu">{children}</main>
      <SiteFooter />
    </div>
  );
}
