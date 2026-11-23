"use client";
import { useEffect, useState } from "react";

type Prompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

/** Proposition d'installer l'espace patient sur l'écran d'accueil (Android : bouton ; iPhone : mode d'emploi). */
export function InstallApp() {
  const [evt, setEvt] = useState<Prompt | null>(null);
  const [ios, setIos] = useState(false);
  const [hidden, setHidden] = useState(true);
  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone;
    let dismissed = false;
    try { dismissed = localStorage.getItem("gs-install-vu") === "1"; } catch { /* rien */ }
    if (standalone || dismissed) return;
    setIos(/iphone|ipad|ipod/i.test(navigator.userAgent));
    setHidden(false);
    const on = (e: Event) => { e.preventDefault(); setEvt(e as Prompt); };
    window.addEventListener("beforeinstallprompt", on);
    return () => window.removeEventListener("beforeinstallprompt", on);
  }, []);
  if (hidden || (!evt && !ios)) return null;
  const close = () => { setHidden(true); try { localStorage.setItem("gs-install-vu", "1"); } catch { /* rien */ } };
  return (
    <div className="flex items-start gap-3 rounded-xl border border-primary/30 bg-primary/5 p-3 text-sm" data-installer>
      <img src="/icons/patient-192.png" alt="" width={40} height={40} className="rounded-lg" />
      <div className="flex-1">
        <b>Installez « Ma santé » sur votre téléphone</b>
        {evt ? <p className="text-muted">Accès direct depuis l&apos;écran d&apos;accueil, comme une application.</p>
          : <p className="text-muted">Sur iPhone : touchez le bouton Partager, puis « Sur l&apos;écran d&apos;accueil ».</p>}
        <div className="mt-2 flex gap-2">
          {evt && <button type="button" className="rounded-lg bg-primary px-3 py-1.5 font-semibold text-white" onClick={async () => { await evt.prompt(); await evt.userChoice; close(); }}>Installer</button>}
          <button type="button" className="rounded-lg border border-line px-3 py-1.5" onClick={close}>Plus tard</button>
        </div>
      </div>
    </div>
  );
}
