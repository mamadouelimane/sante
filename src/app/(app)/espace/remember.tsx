"use client";
import { useEffect } from "react";

/** Mémorise sur ce poste l'espace ouvert par une adresse directe (pris en compte à la navigation suivante). */
export function RememberWorkspace({ k }: { k: string }) {
  useEffect(() => {
    const cur = document.cookie.split("; ").find((c) => c.startsWith("gs-ws="))?.split("=")[1];
    if (cur !== k) document.cookie = `gs-ws=${k}; path=/; max-age=31536000; samesite=lax`;
  }, [k]);
  return null;
}
