"use client";

import Link from "next/link";
import { useRef } from "react";

export function PublicMobileMenu() {
  const menu = useRef<HTMLDetailsElement>(null);
  function close() {
    if (menu.current) menu.current.open = false;
  }

  return <details ref={menu} className="site-mobile-menu" onKeyDown={(event) => {
    if (event.key === "Escape" && menu.current?.open) {
      close();
      menu.current.querySelector("summary")?.focus();
    }
  }}>
    <summary>Menu</summary>
    <nav aria-label="Navigation mobile">
      <Link href="/bienvenue#poles" onClick={close}>Pôles et services</Link>
      <Link href="/bienvenue#parcours" onClick={close}>Votre parcours</Link>
      <Link href="/premier-rendez-vous" onClick={close}>Prendre rendez-vous</Link>
      <Link href="/portail" onClick={close}>Espace patient</Link>
    </nav>
  </details>;
}
