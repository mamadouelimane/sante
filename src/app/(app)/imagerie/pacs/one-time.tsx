"use client";
import { useEffect } from "react";
export function OneTimePacsKey({ value }: { value: string }) {
  useEffect(() => { void fetch("/imagerie/pacs/oublier", { method: "POST" }); }, []);
  return <p className="rounded-lg border-2 border-primary bg-primary/5 p-3 text-sm" data-cle-pacs>Clé du PACS (affichée une seule fois) : <code className="break-all font-mono font-bold" data-cle>{value}</code></p>;
}
