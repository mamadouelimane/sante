"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Rafraîchit la page à intervalle régulier (attente d'une confirmation externe). */
export function AutoRefresh({ seconds = 5 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => router.refresh(), seconds * 1000);
    return () => clearInterval(t);
  }, [router, seconds]);
  return null;
}
