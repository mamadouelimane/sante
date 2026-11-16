import type { Metadata } from "next";
import { DemoProvider } from "@/demo/store";
import { Toasts } from "@/demo/ui";

export const metadata: Metadata = { title: "Mon espace santé · Gravity Santé", description: "Portail patient de démonstration : rendez-vous, résultats, ordonnances, factures et dossier." };

export default function PortailLayout({ children }: { children: React.ReactNode }) {
  return <DemoProvider>{children}<Toasts /></DemoProvider>;
}
