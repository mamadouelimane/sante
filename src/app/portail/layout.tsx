import type { Metadata, Viewport } from "next";

export const metadata: Metadata = {
  manifest: "/portail/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Ma santé", statusBarStyle: "default" },
  icons: { apple: "/icons/patient-apple.png" },
};
export const viewport: Viewport = { themeColor: "#12324a" };

/** Espace patient : installable comme une application sur le téléphone. */
export default function PortailLayout({ children }: { children: React.ReactNode }) {
  return <div className="patient-shell min-h-dvh pb-[calc(5rem+env(safe-area-inset-bottom))] sm:pb-0">{children}</div>;
}
