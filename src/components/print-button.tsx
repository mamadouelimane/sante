"use client";
import { Button } from "./ui";

export function PrintButton({ label = "Imprimer / PDF" }: { label?: string }) {
  return <Button type="button" onClick={() => window.print()} className="no-print">{label}</Button>;
}
