import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Gravity Santé", template: "%s · Gravity Santé" },
  description: "Gestion de clinique : patients, rendez-vous, consultations, laboratoire, facturation.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <body>{children}</body>
    </html>
  );
}
