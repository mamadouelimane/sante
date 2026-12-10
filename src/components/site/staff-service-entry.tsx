import Link from "next/link";
import { ClearDeviceData } from "@/components/offline-status";
import { signIn } from "@/app/(auth)/actions";
import { createClient } from "@/lib/supabase/server";
import { staffDestination } from "@/lib/staff-login-path";

const errors: Record<string, string> = {
  identifiants: "Email ou mot de passe incorrect.",
  "compte-desactive": "Compte désactivé. Contactez l’administrateur de votre établissement.",
  "etablissement-suspendu": "Accès à l’établissement suspendu.",
};

export async function StaffServiceEntry({ service, workspace, error, minutes }: {
  service?: string;
  workspace?: string;
  error?: string;
  minutes?: string;
}) {
  const db = await createClient();
  const { data: { user } } = await db.auth.getUser();
  return (
    <aside id="connexion" className="service-card staff-entry">
      <h2>Accéder au service</h2>
      {user ? <Link className="acc-submit" href={staffDestination(service, workspace)}>Ouvrir mon espace de travail</Link> : <>
        <ClearDeviceData />
        {error && <p role="alert" className="acc-error">{error === "bloque"
          ? `Trop de tentatives. Réessayez dans ${Number(minutes) || 15} minute(s).`
          : errors[error] ?? "La connexion a échoué."}</p>}
        <form className="acc-form" action={signIn}>
          {service && <input type="hidden" name="service" value={service} />}
          {workspace && <input type="hidden" name="espace" value={workspace} />}
          <input type="hidden" name="entree" value="professionnel" />
          <label>Email professionnel<input name="email" type="email" autoComplete="username" required /></label>
          <label>Mot de passe<input name="password" type="password" autoComplete="current-password" required /></label>
          <button className="acc-submit" type="submit">Se connecter au service</button>
        </form>
        <p className="service-muted">Mot de passe oublié ? Demandez un lien d’activation à votre administrateur.</p>
      </>}
    </aside>
  );
}
