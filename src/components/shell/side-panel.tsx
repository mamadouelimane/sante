"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

/**
 * Panneau de saisie à droite du dossier patient (inspiré du panneau de travail d'OpenMRS 3 et du Storyboard d'Epic) :
 * la saisie s'ouvre à côté du dossier, qui reste visible. Fermer = revenir au dossier (bouton, Échap ou clic à côté).
 * Après l'enregistrement, l'action ramène au dossier, ce qui referme le panneau.
 */
export function SidePanel({ title, children }: { title: string; children: React.ReactNode }) {
  const router = useRouter();
  const ref = useRef<HTMLDivElement>(null);
  const [wide, setWide] = useState(false);
  useEffect(() => {
    try { setWide(localStorage.getItem("gs-panneau-large") === "1"); } catch { /* stockage indisponible */ }
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") router.back(); };
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("keydown", onKey); prev?.focus?.(); };
  }, [router]);
  const toggle = () => setWide((w) => { try { localStorage.setItem("gs-panneau-large", w ? "0" : "1"); } catch { /* rien */ } return !w; });
  return (
    <div className="fixed inset-0 z-40 flex justify-end" data-side-panel>
      <button type="button" aria-label="Fermer le panneau et revenir au dossier" tabIndex={-1} className="hidden flex-1 cursor-default bg-black/20 md:block" onClick={() => router.back()} />
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title}
        className={`flex h-full w-full flex-col border-l border-line bg-bg shadow-2xl outline-none ${wide ? "md:w-[min(72rem,92vw)]" : "md:w-[min(46rem,60vw)]"}`}>
        <div className="flex items-center justify-between gap-2 border-b border-line bg-surface px-4 py-2">
          <p className="text-sm font-semibold">{title}</p>
          <div className="flex items-center gap-1">
            <button type="button" onClick={toggle} className="hidden rounded-md px-2 py-1 text-xs text-ink-2 hover:bg-bg md:block" data-panel-width>{wide ? "Réduire" : "Élargir"}</button>
            <button type="button" onClick={() => router.back()} className="rounded-md px-2 py-1 text-sm font-semibold text-ink-2 hover:bg-bg" data-panel-close>Fermer ✕</button>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto p-4">{children}</div>
      </div>
    </div>
  );
}
