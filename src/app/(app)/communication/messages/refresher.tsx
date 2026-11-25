"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Rafraîchit la conversation toutes les 10 secondes tant que l'onglet est visible. */
export function Refresher({ every = 10000 }: { every?: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === "visible") router.refresh(); }, every);
    return () => clearInterval(t);
  }, [router, every]);
  return null;
}
