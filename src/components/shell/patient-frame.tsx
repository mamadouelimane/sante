"use client";
import { usePathname } from "next/navigation";

/** Colonne patient : masquée sur la fiche principale, qui porte déjà l'identité complète. */
export function PatientFrame({ id, column, children }: { id: string; column: React.ReactNode; children: React.ReactNode }) {
  const path = usePathname();
  if (path === `/patients/${id}`) return <>{children}</>;
  return (
    <div className="lg:grid lg:grid-cols-[264px_minmax(0,1fr)] lg:gap-6">
      {column}
      <div className="min-w-0">{children}</div>
    </div>
  );
}
