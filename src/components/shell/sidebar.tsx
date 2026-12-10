"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "./icons";

export type NavItem = { href: string; label: string; icon?: string };
export type NavSpace = { key: string; label: string; items: NavItem[] };

function isCurrent(path: string, href: string) {
  return path === href || (href !== "/" && path.startsWith(href + "/"));
}

export function Sidebar({ primary, spaces, workspaces, currentWorkspace, lang }: {
  primary: NavItem[];
  spaces: NavSpace[];
  workspaces: NavItem[];
  currentWorkspace?: string;
  lang: "fr" | "en";
}) {
  const path = usePathname();
  const active = [...primary, ...spaces.flatMap(({ items }) => items), ...workspaces]
    .filter(({ href }) => isCurrent(path, href))
    .reduce((best, { href }) => href.length > best.length ? href : best, "");
  const heading = lang === "en" ? "My work" : "Mon travail";
  const sections = lang === "en" ? "Other functions" : "Autres fonctions";
  const switchLabel = lang === "en" ? "Change workspace" : "Changer d’espace";

  function item(link: NavItem, nested = false, markCurrent = true) {
    return (
      <li key={link.href}>
        <Link className={nested ? "staff-nav-link staff-nav-sub" : "staff-nav-link"} href={link.href}
          aria-current={markCurrent && link.href === active ? (path === link.href ? "page" : "location") : undefined}>
          {link.icon && <Icon name={link.icon} size={18} />}
          <span>{link.label}</span>
        </Link>
      </li>
    );
  }

  return (
    <nav className="staff-nav" aria-label={lang === "en" ? "Staff navigation" : "Navigation du personnel"}>
      {currentWorkspace && <div className="staff-workspace" data-ws-current>
        <Icon name="accueil" size={18} /><span>{currentWorkspace}</span>
      </div>}
      {workspaces.length > 1 && <details className="staff-nav-switch">
        <summary><span>{switchLabel}</span><Icon name="chevron" size={14} /></summary>
        <ul>{workspaces.map((link) => item(link, true, !primary.some(({ href }) => href === link.href)))}</ul>
      </details>}
      {primary.length > 0 && <>
        <p className="staff-nav-heading">{heading}</p>
        <ul data-ws-nav>{primary.map((link) => item(link))}</ul>
      </>}
      {spaces.length > 0 && <>
        <p className="staff-nav-heading">{sections}</p>
        {spaces.map((space) => (
          <details key={space.key} open={space.items.some(({ href }) => active === href) || undefined}
            data-space={space.key} className="staff-nav-group">
            <summary><Icon name={space.key} size={18} /><span>{space.label}</span><Icon name="chevron" size={14} /></summary>
            <ul>{space.items.map((link) => item(link, true))}</ul>
          </details>
        ))}
      </>}
    </nav>
  );
}
