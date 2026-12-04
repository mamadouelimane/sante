// Application mobile du patient : manifeste propre à l'espace patient (installable sur l'écran d'accueil).
export const dynamic = "force-static";
export function GET() {
  return Response.json({
    name: "Mon espace santé — Hôpital Excellence",
    short_name: "Ma santé",
    description: "Résultats, ordonnances, rendez-vous, factures et messages avec votre équipe soignante.",
    id: "/portail/",
    start_url: "/portail/espace",
    scope: "/portail",
    display: "standalone",
    orientation: "portrait",
    background_color: "#f3f6f7",
    theme_color: "#12324a",
    lang: "fr",
    icons: [
      { src: "/icons/patient-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/patient-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/patient-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Mes résultats", url: "/portail/espace?vue=resultats" },
      { name: "Prendre rendez-vous", url: "/portail/espace?vue=rendez-vous" },
      { name: "Mes messages", url: "/portail/messages" },
    ],
  }, { headers: { "content-type": "application/manifest+json" } });
}
