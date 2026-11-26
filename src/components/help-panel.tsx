"use client";
import Link from "next/link";
import { useState } from "react";
import { usePathname } from "next/navigation";
import { helpFor } from "@/lib/training";

/** Bouton « Aide » présent sur tous les écrans : aide de l'écran affiché. */
export function HelpPanel({ onOpen, labels = { open: "? Aide", close: "Fermer", path: "Mon parcours de formation" } }: { onOpen: () => Promise<void>; labels?: { open: string; close: string; path: string } }) {
  const [open, setOpen] = useState(false);
  const path = usePathname();
  const h = helpFor(path);
  return (
    <div className="no-print fixed bottom-4 right-4 z-40 flex flex-col items-end gap-2" data-help-fab>
      {open && (
        <div role="dialog" aria-label={`Aide : ${h.title}`} data-aide className="w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-line bg-surface p-4 text-sm shadow-xl">
          <div className="mb-1 flex items-start justify-between gap-2">
            <h2 className="font-bold">{h.title}</h2>
            <button onClick={() => setOpen(false)} aria-label="Fermer l'aide" className="text-muted">✕</button>
          </div>
          <p className="mb-2 text-muted">{h.intro}</p>
          <ol className="list-decimal space-y-1 pl-5">{h.steps.map((s) => <li key={s}>{s}</li>)}</ol>
          {h.tips?.length ? <ul className="mt-2 space-y-1 text-xs text-muted">{h.tips.map((t) => <li key={t}>💡 {t}</li>)}</ul> : null}
          <div className="mt-3 flex flex-wrap gap-3">
            <Link href="/formation" onClick={() => setOpen(false)} className="text-xs font-semibold text-primary underline">{labels.path}</Link>
            <Link href={`/support/nouvelle?page=${encodeURIComponent(path)}`} onClick={() => setOpen(false)} className="text-xs font-semibold text-primary underline" data-signaler>Signaler un problème</Link>
          </div>
        </div>
      )}
      <button
        onClick={() => { setOpen((o) => !o); if (!open) void onOpen(); }}
        className="rounded-full bg-primary px-4 py-2 text-sm font-semibold text-white shadow-lg" data-bouton-aide aria-expanded={open}>
        {open ? labels.close : labels.open}
      </button>
    </div>
  );
}
