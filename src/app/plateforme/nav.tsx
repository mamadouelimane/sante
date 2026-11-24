"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [["/plateforme", "Vue d'ensemble"], ["/plateforme/etablissements", "Établissements"], ["/plateforme/utilisateurs", "Utilisateurs"],
  ["/plateforme/support", "Support"], ["/plateforme/autorites", "Autorités sanitaires"], ["/plateforme/securite", "Sécurité et sauvegardes"], ["/plateforme/operateurs", "Opérateurs"], ["/plateforme/journal", "Journal"]];

export function PlatformNav() {
  const path = usePathname();
  return (
    <nav className="flex flex-wrap gap-1">
      {TABS.map(([href, label]) => {
        const on = href === "/plateforme" ? path === href : path.startsWith(href);
        return <Link key={href} href={href} className={`rounded-md px-3 py-1.5 text-sm ${on ? "bg-white/15 font-semibold text-white" : "text-white/70 hover:text-white"}`}>{label}</Link>;
      })}
    </nav>
  );
}
