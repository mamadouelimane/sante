import { WorkspaceHome } from "./home";

export const metadata = { title: "Ma file" };
export const dynamic = "force-dynamic";

/** Point d'entrée après connexion : la file de l'espace de travail actif, sans redirection. */
export default async function Page({ searchParams }: { searchParams: Promise<{ refuse?: string }> }) {
  const { refuse } = await searchParams;
  return <WorkspaceHome refused={refuse} />;
}
