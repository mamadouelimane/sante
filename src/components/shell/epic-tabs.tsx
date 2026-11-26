"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";

type Tab = { id: string; name: string };
const KEY = "gs-tabs";
const read = (): Tab[] => { try { return JSON.parse(localStorage.getItem(KEY) ?? "[]"); } catch { return []; } };

/** Onglets de dossiers ouverts (style Epic) : quatre au plus, sur ce poste. */
export function EpicTabs({ home, homeLabel }: { home: string; homeLabel: string }) {
  const path = usePathname();
  const router = useRouter();
  const [tabs, setTabs] = useState<Tab[]>([]);
  useEffect(() => { const up = () => setTabs(read()); up(); window.addEventListener(KEY, up); return () => window.removeEventListener(KEY, up); }, []);
  const close = (id: string) => {
    const n = read().filter((t) => t.id !== id);
    try { localStorage.setItem(KEY, JSON.stringify(n)); } catch { /* stockage indisponible */ }
    setTabs(n);
    if (path.startsWith(`/patients/${id}`)) router.push(home);
  };
  const cls = (on: boolean) => `flex items-center gap-2 rounded-t-lg border border-b-0 px-3 py-1.5 text-sm ${on ? "border-line bg-surface font-semibold text-ink" : "border-transparent text-muted hover:text-ink"}`;
  return (
    <div className="no-print flex items-end gap-1 overflow-x-auto border-b border-line bg-bg px-3 pt-1.5" data-epic-tabs>
      <Link href={home} className={cls(path.startsWith("/espace"))}>{homeLabel}</Link>
      {tabs.map((t) => (
        <span key={t.id} className={cls(path.startsWith(`/patients/${t.id}`))} data-patient-tab>
          <Link href={`/patients/${t.id}`} className="max-w-48 truncate">{t.name}</Link>
          <button type="button" onClick={() => close(t.id)} aria-label={`Fermer le dossier de ${t.name}`} className="text-muted hover:text-danger">×</button>
        </span>))}
    </div>
  );
}

/** Ajoute le dossier ouvert aux onglets (le plus ancien sort au-delà de quatre). */
export function TrackPatientTab({ id, name }: { id: string; name: string }) {
  useEffect(() => {
    const cur = read();
    const n = cur.some((t) => t.id === id) ? cur.map((t) => (t.id === id ? { id, name } : t)) : [...cur, { id, name }].slice(-4);
    try { localStorage.setItem(KEY, JSON.stringify(n)); } catch { /* stockage indisponible */ }
    window.dispatchEvent(new Event(KEY));
  }, [id, name]);
  return null;
}
