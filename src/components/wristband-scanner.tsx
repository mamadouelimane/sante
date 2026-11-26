"use client";
import { useEffect, useRef, useState } from "react";

type Detector = { detect: (s: CanvasImageSource) => Promise<{ rawValue: string }[]> };
declare global { interface Window { BarcodeDetector?: new (o?: { formats: string[] }) => Detector } }

/** Champ « bracelet » : douchette (saisie clavier + Entrée) ou caméra du téléphone quand le navigateur sait lire les codes-barres. */
export function WristbandScanner({ name = "scan", label = "Scanner le bracelet", placeholder = "N° du bracelet" }: { name?: string; label?: string; placeholder?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [on, setOn] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  // détecté après l'affichage : le serveur ne connaît pas l'appareil (sinon le rendu diffère et l'hydratation échoue)
  const [camera, setCamera] = useState(false);
  useEffect(() => { setCamera(!!window.BarcodeDetector && !!navigator.mediaDevices); }, []);

  async function start() {
    if (!window.BarcodeDetector) return;
    setMsg(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
      setOn(true);
      const v = video.current!; v.srcObject = stream; await v.play();
      const det = new window.BarcodeDetector({ formats: ["code_128", "qr_code", "code_39", "data_matrix"] });
      const stop = () => { stream.getTracks().forEach((t) => t.stop()); setOn(false); };
      const t0 = Date.now();
      const loop = async () => {
        if (Date.now() - t0 > 30_000) { stop(); setMsg("Aucun code lu : saisissez le numéro."); return; }
        const r = await det.detect(v).catch(() => []);
        if (r[0]?.rawValue) { stop(); input.current!.value = r[0].rawValue; input.current!.form?.requestSubmit(); return; }
        requestAnimationFrame(loop);
      };
      loop();
    } catch { setMsg("Caméra indisponible : utilisez la douchette ou saisissez le numéro."); }
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-2">
        <input ref={input} name={name} autoComplete="off" autoCapitalize="characters" placeholder={placeholder} aria-label={label}
          className="min-w-0 flex-1 rounded-lg border border-line px-3 py-3 text-lg font-mono uppercase" data-scan />
        {camera && <button type="button" onClick={start} className="rounded-lg border border-line px-3 text-sm" aria-label="Lire avec la caméra">📷</button>}
        <button type="submit" className="rounded-lg bg-primary px-4 font-semibold text-white">OK</button>
      </div>
      <video ref={video} className={on ? "w-full rounded-lg" : "hidden"} muted playsInline />
      {msg && <p className="text-sm text-warn">{msg}</p>}
    </div>
  );
}
