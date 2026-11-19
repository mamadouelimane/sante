"use client";
import { useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

/** Écran d'erreur : propose de réessayer et transmet l'erreur au journal de supervision de l'établissement. */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const path = usePathname();
  useEffect(() => {
    fetch("/api/erreurs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ path, message: error.message, digest: error.digest }) }).catch(() => {});
  }, [error, path]);
  return (
    <div className="grid min-h-[50vh] place-items-center text-center" data-erreur>
      <div className="max-w-md">
        <h1 className="text-xl font-bold">Une erreur est survenue</h1>
        <p className="mt-2 text-sm text-muted">L&apos;incident a été enregistré pour l&apos;équipe technique{error.digest ? ` (référence ${error.digest})` : ""}. Vos données déjà enregistrées ne sont pas perdues.</p>
        <div className="mt-4 flex justify-center gap-3">
          <button onClick={() => reset()} className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white">Réessayer</button>
          <Link href="/" className="rounded-lg border border-line px-4 py-2 text-sm font-semibold">Tableau de bord</Link>
        </div>
        <p className="mt-4 text-xs text-muted">Si le problème persiste, consultez la <Link className="text-primary underline" href="/etat">page d&apos;état du service</Link>.</p>
      </div>
    </div>
  );
}
