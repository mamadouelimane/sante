import { WS, type WorkspaceKey } from "./workspaces";

export const serviceSlug = (value: unknown) =>
  typeof value === "string" && value.length <= 150 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) ? value : null;

export function staffDestination(service: unknown, workspace: unknown) {
  const slug = serviceSlug(service);
  if (slug) return `/services/ouvrir/${slug}`;
  if (typeof workspace === "string" && WS.has(workspace as WorkspaceKey)) return `/espace/${workspace}`;
  return "/espace";
}

export function verificationUrl(service: unknown, workspace: unknown, error = false) {
  const query = new URLSearchParams();
  const slug = serviceSlug(service);
  if (slug) query.set("service", slug);
  if (typeof workspace === "string" && WS.has(workspace as WorkspaceKey)) query.set("espace", workspace);
  if (error) query.set("erreur", "1");
  return "/connexion/verification" + (query.size ? `?${query}` : "");
}
