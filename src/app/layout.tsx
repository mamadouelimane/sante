import { EnvironmentBanner } from "@/components/environment-banner";
import type { Metadata } from "next";
import "@fontsource-variable/inter";
import "@fontsource/space-grotesk/500.css";
import "@fontsource/space-grotesk/600.css";
import "@fontsource/space-grotesk/700.css";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Gravity Santé", template: "%s · Gravity Santé" },
  description: "Système d'information hospitalier : patients, urgences, hospitalisation, pharmacie, facturation.",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icon.svg", apple: "/icon.svg" },
};

export const viewport = { themeColor: "#0b6b55" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <body><EnvironmentBanner />{children}<script dangerouslySetInnerHTML={{ __html: `if("serviceWorker" in navigator){window.addEventListener("load",function(){navigator.serviceWorker.register("/sw.js").catch(function(){})})}` }} /></body>
    </html>
  );
}
