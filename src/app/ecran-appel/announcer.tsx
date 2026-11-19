"use client";
import { useEffect, useRef } from "react";

/** Annonce vocale du dernier appel (une seule fois par appel). */
export function Announcer({ id, text, lang = "fr" }: { id: number | null; text: string; lang?: string }) {
  const last = useRef<number | null>(null);
  useEffect(() => {
    if (id === null) return;
    const seen = Number(sessionStorage.getItem("gs-dernier-appel") ?? 0);
    if (last.current === id || seen >= id) { last.current = id; return; }
    last.current = id;
    try { sessionStorage.setItem("gs-dernier-appel", String(id)); } catch { /* navigation privée */ }
    try {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = lang === "en" ? "en-GB" : "fr-FR"; u.rate = 0.9;
      window.speechSynthesis.cancel(); window.speechSynthesis.speak(u);
    } catch { /* synthèse vocale indisponible */ }
  }, [id, text]);
  return null;
}
