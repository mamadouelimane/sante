import { requireRole } from "@/lib/session";
import { SettingsNav } from "./settings-nav";

export default async function Layout({ children }: { children: React.ReactNode }) {
  await requireRole(["admin"]);
  return (
    <>
      <h1 className="mb-4 text-2xl font-bold tracking-tight">Paramètres</h1>
      <SettingsNav />
      {children}
    </>
  );
}
