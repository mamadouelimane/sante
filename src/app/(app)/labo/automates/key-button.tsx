"use client";
import { useEffect } from "react";

/** Affiche la clé reçue une seule fois, puis efface le cookie qui l'a transportée (sans recharger la page). */
export function OneTimeKey({ value }: { value: string }) {
  useEffect(() => { void fetch("/labo/automates/oublier", { method: "POST" }); }, []);
  return <p className="rounded-lg border-2 border-primary bg-primary/5 p-2 text-xs" data-cle-automate>Clé (affichée une seule fois, à recopier dans l&apos;intergiciel) : <code className="break-all font-mono font-bold" data-cle>{value}</code></p>;
}
