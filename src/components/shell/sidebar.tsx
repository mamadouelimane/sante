"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Icon } from "./icons";

export type NavItem = { href: string; label: string };
export type NavSpace = { key: string; label: string; items: NavItem[] };

const isActive = (path: string, href: string) => (href === "/" ? path === "/" : path === href || path.startsWith(href + "/"));

/** Menu par espaces de travail : l'espace courant est ouvert, les autres repliés (mémorisé sur ce poste). */
export function Sidebar({ top, spaces, topIcons }: { top: NavItem[]; spaces: NavSpace[]; topIcons: string[] }) {
  const path = usePathname();
  const current = spaces.find((s) => s.items.some((i) => isActive(path, i.href)))?.key;
  const [open, setOpen] = useState<Record<string, boolean>>({});
  useEffect(() => {
    try { setOpen(JSON.parse(localStorage.getItem("gs-nav-open") ?? "{}")); } catch { /* stockage indisponible */ }
  }, []);
  const toggle = (k: string, v: boolean) => {
    const n = { ...open, [k]: v };
    setOpen(n);
    try { localStorage.setItem("gs-nav-open", JSON.stringify(n)); } catch { /* stockage indisponible */ }
  };
  const link = (i: NavItem, sub = false, icon?: string) => {
    const a = isActive(path, i.href);
    return (
      <Link key={i.href} href={i.href} aria-current={a ? "page" : undefined}
        className={`flex items-center gap-3 rounded-[10px] ${sub ? "py-1.5 pl-3 pr-2 text-[13.5px]" : "px-3 py-2 text-sm font-medium"} transition ${a ? "bg-primary-soft font-semibold text-primary" : sub ? "text-ink-2 hover:bg-bg hover:text-ink" : "text-ink hover:bg-bg"}`}>
        {icon && <Icon name={icon} size={18} />}{i.label}
      </Link>
    );
  };
  return (
    <nav className="flex flex-1 flex-col gap-0.5" aria-label="Menu principal">
      {top.map((t, n) => link(t, false, topIcons[n]))}
      <div className="mb-1 mt-4 px-3 text-xs font-semibold text-muted">Espaces</div>
      {spaces.map((s) => {
        const isOpen = open[s.key] ?? s.key === current;
        return (
          <details key={s.key} open={isOpen || s.key === current} data-space={s.key} className="group"
            onToggle={(e) => { const v = (e.currentTarget as HTMLDetailsElement).open; if (v !== isOpen) toggle(s.key, v); }}>
            <summary className={`flex cursor-pointer list-none items-center gap-3 rounded-[10px] px-3 py-2 text-sm font-medium hover:bg-bg [&::-webkit-details-marker]:hidden ${s.key === current ? "text-primary" : "text-ink"}`}>
              <Icon name={s.key} size={18} />
              <span className="flex-1">{s.label}</span>
              <Icon name="chevron" size={14} className="text-muted transition group-open:rotate-90" />
            </summary>
            <div className="mb-1 ml-[21px] flex flex-col gap-px border-l border-line pl-2">{s.items.map((i) => link(i, true))}</div>
          </details>
        );
      })}
    </nav>
  );
}
