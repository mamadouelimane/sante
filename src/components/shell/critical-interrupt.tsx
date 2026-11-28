"use client";
import { useEffect, useRef, useState } from "react";
import { snoozeCritical, takeCritical } from "./ux-actions";

export type CriticalAlert = { id: string; title: string; body: string | null; created_at: string; patient: string | null };

/**
 * Alerte critique concernant un patient : seul cas qui interrompt l'écran (information : listée sans solliciter ;
 * attention : comptée dans la cloche ; critique de gestion : cloche en rouge).
 * Deux choix : prendre en charge (acquitte et ouvre l'écran concerné) ou se le faire rappeler dans 15 minutes.
 */
export function CriticalInterrupt({ alert, more }: { alert: CriticalAlert; more: number }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current; if (d && !d.open) d.showModal(); }, [alert.id]);
  // durée calculée après l'affichage : le serveur et le navigateur n'ont pas la même heure (sinon l'hydratation échoue)
  const [mins, setMins] = useState<number | null>(null);
  useEffect(() => { setMins(Math.max(0, Math.round((Date.now() - +new Date(alert.created_at)) / 60_000))); }, [alert.created_at]);
  return (
    <dialog ref={ref} role="alertdialog" aria-labelledby="crit-title" aria-describedby="crit-body" data-critical-interrupt
      onCancel={(e) => e.preventDefault()}
      className="no-print m-auto w-[min(32rem,calc(100vw-2rem))] rounded-2xl border-2 border-danger bg-surface p-0 text-ink shadow-2xl backdrop:bg-black/50">
      <div className="flex items-center gap-2 bg-danger px-5 py-2.5 text-sm font-bold text-white">
        <span aria-hidden>⚠</span> Alerte critique{more > 0 ? ` · ${more} autre${more > 1 ? "s" : ""} en attente` : ""}
      </div>
      <div className="px-5 py-4">
        <h2 id="crit-title" className="text-lg font-bold">{alert.title}</h2>
        {alert.patient && <p className="mt-1 text-sm font-semibold text-ink-2">{alert.patient}</p>}
        {alert.body && <p id="crit-body" className="mt-2 text-sm text-ink-2">{alert.body}</p>}
        {mins !== null && <p className="mt-2 text-xs text-muted">Reçue {mins < 1 ? "à l'instant" : mins < 60 ? `il y a ${mins} min` : `il y a ${Math.floor(mins / 60)} h ${mins % 60} min`}.</p>}
      </div>
      <div className="flex flex-wrap justify-end gap-2 border-t border-line px-5 py-3">
        <form action={snoozeCritical.bind(null, alert.id)}><button className="rounded-lg border border-line-strong px-3 py-2 text-sm font-semibold hover:bg-bg" data-snooze>Me le rappeler dans 15 min</button></form>
        <form action={takeCritical.bind(null, alert.id)}><button className="rounded-lg bg-danger px-4 py-2 text-sm font-semibold text-white hover:opacity-90" data-take autoFocus>Je prends en charge</button></form>
      </div>
    </dialog>
  );
}
