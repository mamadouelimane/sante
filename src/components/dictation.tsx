"use client";
// Bouton de dictée : enregistre au micro, envoie à /api/ia/dictee, ajoute le texte au champ visé.
// Le soignant relit toujours le texte avant d'enregistrer le formulaire.
import { useEffect, useRef, useState } from "react";

const MAX_SECONDS = 180;
type State = "idle" | "rec" | "busy";

export function Dictation({ target, label = "observation" }: { target: string; label?: string }) {
  const [state, setState] = useState<State>("idle");
  const [secs, setSecs] = useState(0);
  const [msg, setMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const [supported, setSupported] = useState(false);
  useEffect(() => { setSupported(!!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== "undefined"); }, []);

  useEffect(() => () => { if (timer.current) clearInterval(timer.current); rec.current?.stream.getTracks().forEach((t) => t.stop()); }, []);

  async function send(blob: Blob) {
    setState("busy");
    const fd = new FormData();
    fd.append("audio", blob, "dictee");
    fd.append("champ", label);
    try {
      const r = await fetch("/api/ia/dictee", { method: "POST", body: fd });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Échec de la transcription");
      const el = document.querySelector<HTMLTextAreaElement | HTMLInputElement>(`[name="${target}"]`);
      if (el) {
        el.value = el.value.trim() ? `${el.value.trimEnd()}\n${j.text}` : j.text;
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.focus();
      }
      setMsg({ tone: "ok", text: "Texte ajouté : relisez-le avant d'enregistrer." });
    } catch (e) {
      setMsg({ tone: "err", text: e instanceof Error ? e.message : "Échec de la transcription" });
    } finally { setState("idle"); }
  }

  async function start() {
    setMsg(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const type = ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/mp4"].find((t) => MediaRecorder.isTypeSupported(t));
      const r = new MediaRecorder(stream, type ? { mimeType: type, audioBitsPerSecond: 24000 } : undefined);
      chunks.current = [];
      r.ondataavailable = (e) => { if (e.data.size) chunks.current.push(e.data); };
      r.onstop = () => { stream.getTracks().forEach((t) => t.stop()); if (timer.current) clearInterval(timer.current); void send(new Blob(chunks.current, { type: r.mimeType || "audio/webm" })); };
      r.start(1000);
      rec.current = r;
      setSecs(0); setState("rec");
      timer.current = setInterval(() => setSecs((s) => { if (s + 1 >= MAX_SECONDS) r.stop(); return s + 1; }), 1000);
    } catch {
      setMsg({ tone: "err", text: "Micro inaccessible : autorisez le micro pour ce site." });
    }
  }

  if (!supported) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs" data-dictation={target}>
      {state === "rec" ? (
        <button type="button" onClick={() => rec.current?.stop()} className="rounded-md bg-[var(--color-danger,#b42318)] px-2 py-1 font-medium text-white">
          ■ Arrêter ({Math.floor(secs / 60)}:{String(secs % 60).padStart(2, "0")})
        </button>
      ) : (
        <button type="button" onClick={start} disabled={state === "busy"} className="rounded-md border border-line px-2 py-1 font-medium hover:bg-bg disabled:opacity-60">
          {state === "busy" ? "Transcription…" : "🎙 Dicter"}
        </button>
      )}
      {msg && <span role="status" className={msg.tone === "ok" ? "text-muted" : "text-[var(--color-danger,#b42318)]"}>{msg.text}</span>}
    </div>
  );
}
