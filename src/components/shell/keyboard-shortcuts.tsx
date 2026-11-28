"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { idleSignOut } from "../../app/(auth)/idle-action";
import { toggleTheme } from "./ui-actions";

type Item = { href: string; label: string };

/**
 * Raccourcis clavier des gestes fréquents, identiques dans les trois styles d'interface.
 * Alt + chiffre (touche physique, valable en AZERTY comme en QWERTY), Alt + lettre, « ? » pour l'aide.
 * Inactifs pendant la saisie dans un champ, sauf Échap.
 */
export function KeyboardShortcuts({ home, nav }: { home: string; nav: Item[] }) {
  const router = useRouter();
  const [help, setHelp] = useState(false);
  const lockRef = useRef<HTMLFormElement>(null);
  const themeRef = useRef<HTMLFormElement>(null);
  const items = nav.slice(0, 7);

  useEffect(() => {
    const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { setHelp(false); return; }
      if (typing(e.target) || e.ctrlKey || e.metaKey) return;
      if (e.altKey && !e.shiftKey) {
        const d = /^Digit(\d)$/.exec(e.code)?.[1];
        if (d === "0") { e.preventDefault(); router.push(home); return; }
        if (d && items[Number(d) - 1]) { e.preventDefault(); router.push(items[Number(d) - 1].href); return; }
        const k = e.code;
        if (k === "KeyP") { e.preventDefault(); router.push("/patients"); return; }
        if (k === "KeyN") { e.preventDefault(); router.push("/notifications"); return; }
        if (k === "KeyL") { e.preventDefault(); lockRef.current?.requestSubmit(); return; }
        if (k === "KeyT") { e.preventDefault(); themeRef.current?.requestSubmit(); return; }
      }
      if (e.key === "?" && !e.altKey) { e.preventDefault(); setHelp((h) => !h); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router, home, items]);

  const rows: [string, string][] = [
    ["Ctrl K", "Rechercher un patient, un écran, une action"],
    ["Alt 0", "Ma file de travail"],
    ...items.map((n, i): [string, string] => [`Alt ${i + 1}`, n.label]),
    ["Alt P", "Patients"],
    ["Alt N", "Notifications"],
    ["Alt T", "Basculer clair / nuit"],
    ["Alt L", "Verrouiller le poste"],
    ["?", "Afficher ou masquer cette aide"],
  ];
  return (
    <>
      <form ref={lockRef} action={idleSignOut} hidden />
      <form ref={themeRef} action={toggleTheme} hidden />
      {help && (
        <div className="no-print fixed inset-0 z-[60] flex items-center justify-center bg-ink/40 p-4" onClick={() => setHelp(false)} data-shortcuts-help>
          <div role="dialog" aria-modal="true" aria-labelledby="kb-title" className="w-full max-w-md rounded-2xl border border-line bg-surface p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between">
              <h2 id="kb-title" className="text-lg font-bold">Raccourcis clavier</h2>
              <button type="button" onClick={() => setHelp(false)} className="rounded-md px-2 py-1 text-sm text-muted hover:bg-bg" autoFocus>Fermer</button>
            </div>
            <table className="w-full text-sm" data-no-stack>
              <tbody>{rows.map(([k, l]) => (
                <tr key={k} className="border-t border-line"><td className="w-24 py-1.5"><kbd className="rounded border border-line-strong bg-bg px-1.5 py-0.5 font-mono text-xs">{k}</kbd></td><td className="py-1.5">{l}</td></tr>
              ))}</tbody>
            </table>
            <p className="mt-3 text-xs text-muted">Les raccourcis ne s&apos;appliquent pas pendant la saisie dans un champ.</p>
          </div>
        </div>
      )}
    </>
  );
}
