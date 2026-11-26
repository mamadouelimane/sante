"use client";
import { useEffect, useState } from "react";

/** Tableau de widgets (style Expanse) : chacun choisit les widgets affichés, mémorisé sur le poste. */
export function WidgetGrid({ ws, widgets }: { ws: string; widgets: { key: string; title: string; node: React.ReactNode; wide?: boolean }[] }) {
  const storeKey = `gs-widgets-${ws}`;
  const [hidden, setHidden] = useState<string[]>([]);
  const [edit, setEdit] = useState(false);
  useEffect(() => { try { setHidden(JSON.parse(localStorage.getItem(storeKey) ?? "[]")); } catch { /* stockage indisponible */ } }, [storeKey]);
  const toggle = (k: string) => {
    const n = hidden.includes(k) ? hidden.filter((x) => x !== k) : [...hidden, k];
    setHidden(n);
    try { localStorage.setItem(storeKey, JSON.stringify(n)); } catch { /* stockage indisponible */ }
  };
  return (
    <div>
      <div className="mb-3 flex justify-end"><button type="button" onClick={() => setEdit(!edit)} className="rounded-lg border border-line-strong px-3 py-1.5 text-sm font-semibold" data-personnaliser>{edit ? "Terminer" : "Personnaliser"}</button></div>
      {edit && <div className="mb-4 flex flex-wrap gap-2 rounded-xl bg-surface p-3 text-sm">{widgets.map((w) => <label key={w.key} className="flex items-center gap-2 rounded-lg border border-line px-2 py-1"><input type="checkbox" checked={!hidden.includes(w.key)} onChange={() => toggle(w.key)} /> {w.title}</label>)}</div>}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">{widgets.filter((w) => !hidden.includes(w.key)).map((w) => <div key={w.key} data-widget={w.key} className={`min-w-0 ${w.wide ? "md:col-span-2 xl:col-span-3" : ""}`}>{w.node}</div>)}</div>
    </div>
  );
}
