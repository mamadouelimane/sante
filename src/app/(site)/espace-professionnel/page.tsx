import Link from "next/link";
import { createClient } from "@/lib/supabase/server";

export const metadata = {
  title: "Espace professionnel — Hôpital Excellence",
  robots: { index: false, follow: false },
};

export default async function Page() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  return (
    <section className="eco-hero">
      <div className="site-wrap">
        <h1>Espace professionnel</h1>
        <p>Accès au système d’information de l’Hôpital Excellence réservé au personnel habilité.</p>
        <div className="hero-actions">
          <Link href={user ? "/espace" : "/connexion"} className="btn btn-ink">
            {user ? "Ouvrir mon espace professionnel" : "Se connecter"}
          </Link>
          {user && <Link href="/acces" className="btn btn-line">Choisir mon service</Link>}
        </div>
      </div>
    </section>
  );
}
