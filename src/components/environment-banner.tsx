/** Bandeau visible sur les environnements qui ne sont pas la production (GRAVITY_ENVIRONNEMENT=recette|formation|demo). */
export function EnvironmentBanner() {
  const env = process.env.GRAVITY_ENVIRONNEMENT;
  if (!env || env === "production") return null;
  const label: Record<string, string> = { recette: "Environnement de recette : données fictives, ne pas saisir de vrais patients", formation: "Environnement de formation : les données sont remises à zéro chaque nuit", demo: "Démonstration : données fictives" };
  return <div className="sticky top-0 z-50 bg-warn px-4 py-1 text-center text-xs font-semibold text-white" data-env={env} role="status">{label[env] ?? `Environnement « ${env} » : ce n'est pas la production`}</div>;
}
