"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

/** Menu « Plus d'actions » : les actions secondaires, rangées par thème, pour ne garder que l'essentiel à l'écran. */
export function MoreActions({ groups }: { groups: { title: string; items: { label: string; href: string; prefetch?: boolean }[] }[] }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => { if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close); document.addEventListener("keydown", close);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", close); };
  }, [open]);
  const shown = groups.filter((g) => g.items.length);
  if (!shown.length) return null;
  return (
    <div ref={ref} className="relative">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} data-more-actions
        className="inline-flex h-10 items-center gap-2 rounded-[10px] border border-line-strong bg-surface px-4 text-sm font-semibold hover:bg-bg">
        Plus d&apos;actions
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="m6 9 6 6 6-6" /></svg>
      </button>
      {(
        <div hidden={!open} className="absolute right-0 z-40 mt-2 grid w-[min(640px,92vw)] gap-x-6 gap-y-4 rounded-2xl border border-line bg-surface p-5 shadow-[0_18px_50px_rgba(10,25,20,.18)] sm:grid-cols-3">
          {shown.map((g) => (
            <div key={g.title}>
              <div className="mb-1.5 text-xs font-semibold text-muted">{g.title}</div>
              <ul className="flex flex-col">
                {g.items.map((i) => <li key={i.href}><Link href={i.href} prefetch={i.prefetch} onClick={() => setOpen(false)} className="block rounded-lg px-2 py-1.5 text-sm hover:bg-primary-soft hover:text-primary">{i.label}</Link></li>)}
              </ul>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
