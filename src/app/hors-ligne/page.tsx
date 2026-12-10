import Link from "next/link";
import { OfflineEntry } from "./entry";

export const metadata = { title: "Hors ligne" };

export default function Page() {
  return (
    <main className="mx-auto max-w-3xl p-6">
      <h1 className="mb-1 text-2xl font-bold">Mode hors ligne</h1>
      <p className="mb-6 text-sm text-muted">Les constantes saisies ici restent sur cet appareil et sont envoyées automatiquement dès que la connexion revient (vous devez être connecté avec votre compte).</p>
      <OfflineEntry />
      <p className="mt-4"><a className="text-primary underline" href="/hors-ligne/plan-blanc">Main courante du plan blanc hors connexion</a></p>
      <p className="mt-6 text-sm"><Link className="text-primary" href="/soins">← Retour aux soins</Link> · <Link className="text-primary" href="/secours">Fiche de secours</Link></p>
    </main>
  );
}
