import Link from "next/link";
export default function NotFound() {
  return (
    <main className="grid min-h-[60vh] place-items-center text-center">
      <div><h1 className="text-2xl font-bold">Page introuvable</h1><p className="mt-2 text-muted">Ce dossier n&apos;existe pas ou vous n&apos;y avez pas accès.</p><Link href="/" className="mt-4 inline-block font-semibold text-primary">Retour au tableau de bord</Link></div>
    </main>
  );
}
