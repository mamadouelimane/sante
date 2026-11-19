import { redirect } from "next/navigation";
import { portalSession } from "@/lib/portal";
import { portalLogin } from "./actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Mon dossier — portail patient", robots: { index: false } };

const ERR: Record<string, string> = {
  identifiants: "Numéro de dossier ou code d'accès incorrect.",
  bloque: "Trop de tentatives : réessayez dans 15 minutes.",
  session: "Votre session a expiré. Reconnectez-vous.",
};

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  if (await portalSession()) redirect("/portail/espace");
  const sp = await searchParams;
  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-5 px-4 py-8">
      <div>
        <h1 className="text-2xl font-bold">Mon dossier</h1>
        <p className="text-sm text-muted">Résultats d&apos;analyses, ordonnances, factures et rendez-vous.</p>
      </div>
      {sp.erreur && <p className="rounded-lg bg-danger-soft p-3 text-sm text-danger" data-erreur>{ERR[sp.erreur] ?? "Erreur."}</p>}
      {sp.info === "deconnecte" && <p className="rounded-lg bg-ok-soft p-3 text-sm text-ok">Vous êtes déconnecté(e).</p>}
      <form action={portalLogin} className="flex flex-col gap-4 rounded-xl border border-line bg-surface p-5">
        <label className="flex flex-col gap-1 text-sm font-medium">Numéro de dossier
          <input name="file" required autoComplete="username" className="rounded-lg border border-line px-3 py-2 uppercase" placeholder="ex. P-000123" /></label>
        <label className="flex flex-col gap-1 text-sm font-medium">Code d&apos;accès
          <input name="code" required autoComplete="current-password" className="rounded-lg border border-line px-3 py-2 font-mono uppercase tracking-widest" placeholder="XXXX-XXXX" /></label>
        <button className="rounded-lg bg-primary px-4 py-2 font-semibold text-white">Se connecter</button>
      </form>
      <p className="text-xs text-muted">Le code d&apos;accès vous est remis par l&apos;accueil de l&apos;établissement. Ne le communiquez à personne. En cas de perte, demandez un nouveau code : l&apos;ancien cesse aussitôt de fonctionner.</p>
    </main>
  );
}
