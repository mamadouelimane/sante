import { Notice } from "@/components/ui";
import { WorkspaceHome } from "./home";

export const metadata = { title: "Ma file" };
export const dynamic = "force-dynamic";

/** Point d'entrée après connexion : la file de l'espace de travail actif, sans redirection. */
export default async function Page({ searchParams }: { searchParams: Promise<{ refuse?: string; horsService?: string }> }) {
  const { refuse, horsService } = await searchParams;
  return <>{horsService && <Notice tone="info">Ce département n’est pas attribué à votre compte. Vous êtes dans votre espace de travail.</Notice>}<WorkspaceHome refused={refuse} /></>;
}
