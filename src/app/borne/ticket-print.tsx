"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Imprime le ticket puis revient à l'accueil de la borne. */
export function TicketPrint() {
  const router = useRouter();
  useEffect(() => {
    const p = setTimeout(() => { try { window.print(); } catch { /* imprimante absente */ } }, 300);
    const back = setTimeout(() => router.replace("/borne"), 12000);
    return () => { clearTimeout(p); clearTimeout(back); };
  }, [router]);
  return null;
}
