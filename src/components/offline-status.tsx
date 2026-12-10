"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { offline, syncQueue } from "@/lib/offline";
import { crisisContext, syncCrisisEntries } from "@/lib/crisis-offline";

/** Bandeau réseau : signale l'absence de connexion et envoie les saisies en attente au retour du réseau. */
export function OfflineStatus() {
  const [online, setOnline] = useState(true);
  const [pending, setPending] = useState(0);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    const refresh = () => setPending(offline.queue().length);
    const up = async () => {
      setOnline(true);
      const r = await syncQueue();
      refresh();
      if (r.sent) setMsg(`${r.sent} saisie(s) faite(s) hors ligne envoyée(s).`);
      else if (r.error) setMsg(r.error);
      try {
        const context = crisisContext();
        if (context) {
          const crisis = await syncCrisisEntries(context);
          if (crisis.accepted) setMsg(`${crisis.accepted} saisie(s) du plan blanc synchronisée(s).`);
          if (crisis.error) setMsg(crisis.error);
        }
      } catch {
        // La file de crise reste disponible dans son écran de reprise.
      }
    };
    const down = () => setOnline(false);
    setOnline(navigator.onLine);
    refresh();
    if (navigator.onLine) void up();
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    return () => { window.removeEventListener("online", up); window.removeEventListener("offline", down); };
  }, []);
  if (online && !pending && !msg) return null;
  return (
    <div role="status" data-offline-status className={`no-print mb-4 rounded-lg border px-4 py-2 text-sm ${online ? "border-ok/40 bg-ok-soft" : "border-warn/40 bg-warn-soft"}`}>
      {!online && <>Pas de connexion. <Link className="font-semibold underline" href="/hors-ligne">Saisir des constantes hors ligne</Link> ou consulter la <Link className="underline" href="/secours">fiche de secours</Link> déjà enregistrée.</>}
      {online && pending > 0 && <>{pending} saisie(s) hors ligne en attente d&apos;envoi.</>}
      {online && !pending && msg}
    </div>
  );
}

/** Garde sur l'appareil la liste des patients hospitalisés (pour la saisie hors ligne). */
export function SaveOfflinePatients({ list }: { list: Parameters<typeof offline.savePatients>[0] }) {
  useEffect(() => { offline.savePatients(list); }, [list]);
  return null;
}

/** À la connexion : efface les données de patients restées sur l'appareil. */
export function ClearDeviceData() {
  useEffect(() => {
    offline.clearAll();
    navigator.serviceWorker?.controller?.postMessage("clear");
  }, []);
  return null;
}
