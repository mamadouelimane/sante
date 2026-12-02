import Dossier from "./page";

// Adresse d'une saisie du dossier ouverte directement (rechargement) : le dossier s'affiche sous le panneau.
export default function DossierSousPanneau({ params }: { params: Promise<{ id: string }> }) {
  return <Dossier params={params} searchParams={Promise.resolve({})} />;
}
