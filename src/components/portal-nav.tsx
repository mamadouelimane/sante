import Link from "next/link";

const ITEMS = [
  { key: "accueil", href: "/portail/espace", label: "Accueil", icon: "M3 11l9-8 9 8v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z" },
  { key: "resultats", href: "/portail/espace?vue=resultats", label: "Résultats", icon: "M9 3h6v4H9zM5 5h4M15 5h4v16H5V5M8 12h8M8 16h5" },
  { key: "rendez-vous", href: "/portail/espace?vue=rendez-vous", label: "Rendez-vous", icon: "M4 6h16v15H4zM4 10h16M8 3v4M16 3v4" },
  { key: "messages", href: "/portail/messages", label: "Messages", icon: "M4 5h16v11H8l-4 4z" },
  { key: "carnet", href: "/portail/carnet", label: "Carnet", icon: "M6 3h11a1 1 0 0 1 1 1v17H7a2 2 0 0 1-2-2V4a1 1 0 0 1 1-1zM12 8v6M9 11h6" },
];

/** Barre d'onglets en bas de l'écran, comme une application (téléphone seulement). */
export function PortalNav({ active, unread = 0 }: { active: string; unread?: number }) {
  return (
    <nav aria-label="Navigation de l'espace patient" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] sm:hidden" data-barre-app>
      {ITEMS.map((i) => (
        <Link key={i.key} href={i.href} aria-current={active === i.key ? "page" : undefined}
          className={`relative flex min-w-0 flex-col items-center justify-center gap-0.5 px-0.5 py-2 text-center text-[10px] leading-tight font-semibold ${active === i.key ? "text-primary" : "text-muted"}`}>
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" aria-hidden><path d={i.icon} /></svg>
          <span>{i.label}</span>
          {i.key === "messages" && unread > 0 && <span className="absolute right-[22%] top-1 rounded-full bg-danger px-1.5 text-[10px] text-white">{unread}</span>}
        </Link>
      ))}
    </nav>
  );
}
