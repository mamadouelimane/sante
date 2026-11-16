"use client";
import { useEffect, useRef, useState } from "react";

/** Ferme la session après une période sans activité (clavier, souris, toucher). */
export function IdleLogout({ minutes, action }: { minutes: number; action: () => Promise<void> }) {
  const last = useRef(Date.now());
  const [warn, setWarn] = useState(false);
  useEffect(() => {
    const bump = () => { last.current = Date.now(); setWarn(false); };
    const evs = ["mousemove", "keydown", "mousedown", "touchstart", "scroll"];
    evs.forEach((e) => window.addEventListener(e, bump, { passive: true }));
    const t = setInterval(async () => {
      const idle = (Date.now() - last.current) / 60_000;
      if (idle >= minutes) {
        clearInterval(t);
        await action().catch(() => {});
        window.location.href = "/connexion?erreur=inactivite";
      } else setWarn(idle >= minutes - 1);
    }, 5_000);
    return () => { clearInterval(t); evs.forEach((e) => window.removeEventListener(e, bump)); };
  }, [minutes, action]);
  return warn ? (
    <div role="alert" className="no-print fixed bottom-4 right-4 z-50 rounded-lg border border-warn/40 bg-warn-soft px-4 py-3 text-sm shadow-lg">
      Sans activité, votre session sera fermée dans moins d&apos;une minute.
    </div>
  ) : null;
}
