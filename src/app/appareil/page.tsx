import Link from "next/link";
import { signOut } from "../(auth)/actions";

export const metadata = { title: "Appareil en attente d'autorisation" };

/** Page affichée quand l'établissement n'autorise que les appareils approuvés par l'administrateur. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const revoked = sp.statut === "revoque";
  return (
    <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center gap-5 px-6" data-appareil={revoked ? "revoque" : "en_attente"}>
      <h1 className="text-2xl font-bold">{revoked ? "Cet appareil n’est plus autorisé" : "Cet appareil attend une autorisation"}</h1>
      <p className="text-muted">
        {revoked
          ? "L’administrateur de l’établissement a retiré l’accès depuis cet appareil. Utilisez un appareil autorisé ou demandez-lui de le réautoriser."
          : "Votre établissement n’ouvre le dossier patient que sur les appareils approuvés. La demande vient d’être transmise à l’administrateur : dès qu’il l’aura acceptée dans Paramètres, Appareils autorisés, rechargez cette page."}
      </p>
      <div className="flex gap-3">
        <Link href="/" className="rounded-lg bg-primary px-4 py-2 font-semibold text-white">Réessayer</Link>
        <form action={signOut}><button className="rounded-lg border border-line px-4 py-2 font-semibold">Se déconnecter</button></form>
      </div>
    </main>
  );
}
