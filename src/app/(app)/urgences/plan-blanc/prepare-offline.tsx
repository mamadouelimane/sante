"use client";

import { useState } from "react";
import { prepareCrisisContext, type CrisisContext } from "@/lib/crisis-offline";

export function PrepareCrisisOffline({ context }: { context: CrisisContext }) {
  const [error, setError] = useState("");
  async function prepare() {
    try {
      if (!navigator.serviceWorker?.controller || !await caches.match("/hors-ligne/plan-blanc")) {
        setError("Page hors ligne en cours de préparation. Actualisez le plan blanc avec la connexion.");
        return;
      }
      prepareCrisisContext(context);
      window.location.assign("/hors-ligne/plan-blanc");
    } catch {
      setError("Cet appareil ne permet pas de préparer la saisie hors connexion.");
    }
  }
  return <div className="mb-4">
    <button type="button" onClick={prepare} className="font-semibold text-primary underline">Préparer la saisie hors connexion</button>
    {error && <p role="alert" className="text-sm text-danger">{error}</p>}
  </div>;
}
