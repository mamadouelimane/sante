"use client";
import { useRef, useState } from "react";

/** Remplit lat/lng avec la position du téléphone puis envoie le formulaire parent (ou seulement remplit, si fill). */
export function GeoButton({ label = "Envoyer ma position", fill = false }: { label?: string; fill?: boolean }) {
  const lat = useRef<HTMLInputElement>(null), lng = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<string | null>(null);
  function go(e: React.MouseEvent<HTMLButtonElement>) {
    const form = e.currentTarget.form;
    if (!navigator.geolocation) { setMsg("Position indisponible sur cet appareil."); return; }
    setMsg("Recherche de la position…");
    navigator.geolocation.getCurrentPosition(
      (p) => {
        const la = p.coords.latitude.toFixed(6), ln = p.coords.longitude.toFixed(6);
        if (fill && form) { (form.elements.namedItem("lat") as HTMLInputElement).value = la; (form.elements.namedItem("lng") as HTMLInputElement).value = ln; setMsg(`Position : ${la}, ${ln}`); return; }
        lat.current!.value = la; lng.current!.value = ln; form?.requestSubmit();
      },
      () => setMsg("Position refusée ou introuvable : autorisez la localisation."),
      { enableHighAccuracy: true, timeout: 15000 },
    );
  }
  return (
    <span className="inline-flex flex-col gap-1">
      {!fill && <><input ref={lat} type="hidden" name="lat" /><input ref={lng} type="hidden" name="lng" /></>}
      <button type="button" onClick={go} className="rounded-lg border border-line px-3 py-2 text-sm font-semibold">{label}</button>
      {msg && <span className="text-xs text-muted">{msg}</span>}
    </span>
  );
}
