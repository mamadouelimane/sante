"use client";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { parseVoiceCommand } from "@/lib/voice-commands";
import { idleSignOut } from "../../app/(auth)/idle-action";
import { toggleTheme } from "./ui-actions";

const MAX_MS = 6000;
type State = "idle" | "rec" | "busy";

/**
 * Commande vocale : quelques secondes au micro, transcrites par le service de dictée de l'établissement
 * (le même que la dictée des observations), puis traduites en navigation. Aucune écriture à la voix.
 */
export function VoiceCommand({ home, destinations, canReadVitals }: { home: string; destinations: string[]; canReadVitals: boolean }) {
  const router = useRouter();
  const path = usePathname();
  const [supported, setSupported] = useState(false);
  const [state, setState] = useState<State>("idle");
  const [msg, setMsg] = useState<string | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const stopTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lockRef = useRef<HTMLFormElement>(null);
  const themeRef = useRef<HTMLFormElement>(null);
  useEffect(() => { setSupported(!!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== "undefined"); }, []);
  useEffect(() => () => { if (stopTimer.current) clearTimeout(stopTimer.current); rec.current?.stream.getTracks().forEach((t) => t.stop()); }, []);
  useEffect(() => { if (!msg) return; const t = setTimeout(() => setMsg(null), 6000); return () => clearTimeout(t); }, [msg]);

  async function run(blob: Blob) {
    setState("busy");
    try {
      const fd = new FormData(); fd.append("audio", blob, "commande"); fd.append("champ", "commande");
      const r = await fetch("/api/ia/dictee", { method: "POST", body: fd });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || "Transcription indisponible");
      const patient = /^\/patients\/([0-9a-f-]{36})/.exec(path)?.[1] ?? null;
      const a = parseVoiceCommand(String(j.text ?? ""), { home, patient });
      if (a.kind === "go") {
        const target = a.href.split(/[?#]/, 1)[0];
        const patientPage = patient && destinations.includes("/patients")
          && (target === `/patients/${patient}` || (canReadVitals && target === `/patients/${patient}/courbes`));
        if (!destinations.includes(target) && !patientPage) { setMsg("Cet écran n’est pas dans vos raccourcis autorisés."); return; }
        setMsg(a.label);
        router.push(a.href);
      }
      else if (a.kind === "theme") { setMsg(a.label); themeRef.current?.requestSubmit(); }
      else if (a.kind === "lock") { lockRef.current?.requestSubmit(); }
      else if (a.kind === "help") setMsg(`Dites par exemple : « Ma file », « Alertes » ou « Mode nuit ».`);
      else if (a.kind === "unknown") setMsg(`Commande non comprise : « ${a.heard || "…"} ». Exemples : « Ma file » ou « Alertes ».`);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Transcription indisponible");
    } finally { setState("idle"); }
  }

  async function toggle() {
    if (state === "rec") { rec.current?.stop(); return; }
    if (state !== "idle") return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const chunks: Blob[] = [];
      const r = new MediaRecorder(stream);
      r.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      r.onstop = () => { stream.getTracks().forEach((t) => t.stop()); if (stopTimer.current) clearTimeout(stopTimer.current); void run(new Blob(chunks, { type: r.mimeType || "audio/webm" })); };
      rec.current = r; r.start(); setState("rec"); setMsg("Parlez… (6 secondes au plus)");
      stopTimer.current = setTimeout(() => { if (r.state === "recording") r.stop(); }, MAX_MS);
    } catch { setMsg("Micro refusé ou indisponible sur ce poste."); }
  }

  if (!supported) return null;
  return (
    <span className="relative" data-voice>
      <form ref={lockRef} action={idleSignOut} hidden />
      <form ref={themeRef} action={toggleTheme} hidden />
      <button type="button" onClick={toggle} aria-pressed={state === "rec"} aria-label={state === "rec" ? "Arrêter l'écoute" : "Commande vocale"} title="Commande vocale (ex. « Ma file », « Rechercher Diallo »)"
        className={`flex h-10 w-10 items-center justify-center rounded-[10px] border text-sm ${state === "rec" ? "animate-pulse border-danger bg-danger text-white" : "border-line-strong text-ink hover:bg-bg"}`} data-voice-button>
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg>
      </button>
      {(msg || state === "busy") && <span role="status" className="absolute right-0 top-12 z-50 w-64 rounded-xl border border-line bg-surface p-2.5 text-xs text-ink shadow-lg" data-voice-status>{state === "busy" ? "Compréhension de la commande…" : msg}</span>}
    </span>
  );
}
