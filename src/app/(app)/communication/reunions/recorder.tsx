"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { finishRecording, startRecording } from "./meeting-actions";

type Mode = "salle" | "visio_son" | "visio_video";
const CHUNK = 3 * 1024 * 1024;
const fmt = (s: number) => `${String(Math.floor(s / 3600)).padStart(2, "0")}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

async function send(id: string, seq: number, blob: Blob) {
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const r = await fetch(`/api/communication/enregistrements/${id}/morceaux?seq=${seq}`, { method: "POST", body: blob, headers: { "Content-Type": "application/octet-stream" } });
      if (r.ok) return;
      if (r.status < 500) throw new Error((await r.json().catch(() => ({}))).erreur ?? `Erreur ${r.status}`);
    } catch (e) { if (attempt === 3) throw e; }
    await new Promise((res) => setTimeout(res, 1500 * (attempt + 1)));
  }
}

/** Enregistre la réunion (micro de la salle, ou onglet de la visioconférence) et envoie l'enregistrement par morceaux au fil de l'eau. */
export function Recorder({ meetingId, visio }: { meetingId: string; visio: boolean }) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>(visio ? "visio_son" : "salle");
  const [informed, setInformed] = useState(false);
  const [state, setState] = useState<"pret" | "enregistrement" | "envoi" | "termine">("pret");
  const [error, setError] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [sent, setSent] = useState(0);
  const [progress, setProgress] = useState<number | null>(null);
  const rec = useRef<{ recorder: MediaRecorder; streams: MediaStream[]; id: string; seq: number; queue: Promise<void>; t0: number; ctx?: AudioContext } | null>(null);

  useEffect(() => {
    if (state !== "enregistrement") return;
    const t = setInterval(() => setElapsed((Date.now() - (rec.current?.t0 ?? Date.now())) / 1000), 1000);
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => { clearInterval(t); window.removeEventListener("beforeunload", warn); };
  }, [state]);

  async function start() {
    setError(null);
    if (!informed) { setError("Confirmez que les participants sont informés de l'enregistrement."); return; }
    const streams: MediaStream[] = [];
    let ctx: AudioContext | undefined;
    try {
      let stream: MediaStream;
      const mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      streams.push(mic);
      if (mode === "salle") stream = mic;
      else {
        const screen = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
        streams.push(screen);
        ctx = new AudioContext();
        const dest = ctx.createMediaStreamDestination();
        ctx.createMediaStreamSource(mic).connect(dest);
        if (screen.getAudioTracks().length) ctx.createMediaStreamSource(new MediaStream(screen.getAudioTracks())).connect(dest);
        stream = new MediaStream([...(mode === "visio_video" ? screen.getVideoTracks() : []), ...dest.stream.getAudioTracks()]);
        screen.getVideoTracks()[0]?.addEventListener("ended", () => { void stop(); });
      }
      const video = mode === "visio_video";
      const mime = (video ? ["video/webm;codecs=vp8,opus", "video/webm"] : ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"]).find((m) => MediaRecorder.isTypeSupported(m)) ?? "";
      if (!mime) throw new Error("Ce navigateur ne sait pas enregistrer : utilisez Chrome, Edge ou Firefox.");
      const res = await startRecording(meetingId, video ? "video" : "audio", mode === "salle" ? "salle" : "visio", mime, null, informed);
      if ("error" in res) throw new Error(res.error);
      const recorder = new MediaRecorder(stream, { mimeType: mime, audioBitsPerSecond: 32000, ...(video ? { videoBitsPerSecond: 600000 } : {}) });
      const r = { recorder, streams, id: res.id!, seq: 0, queue: Promise.resolve(), t0: Date.now(), ctx };
      rec.current = r;
      recorder.ondataavailable = (e) => {
        if (!e.data.size) return;
        const seq = r.seq++;
        r.queue = r.queue.then(() => send(r.id, seq, e.data)).then(() => setSent((n) => n + 1)).catch((err) => setError(`Envoi interrompu : ${(err as Error).message}`));
      };
      recorder.start(10000);
      setElapsed(0); setSent(0); setState("enregistrement");
    } catch (e) {
      streams.forEach((s) => s.getTracks().forEach((t) => t.stop()));
      await ctx?.close().catch(() => null);
      setError((e as Error).name === "NotAllowedError" ? "Accès au micro ou à l'écran refusé par le navigateur." : (e as Error).message);
    }
  }

  async function stop() {
    const r = rec.current;
    if (!r || r.recorder.state === "inactive") return;
    setState("envoi");
    await new Promise<void>((res) => { r.recorder.addEventListener("stop", () => res(), { once: true }); r.recorder.stop(); });
    r.streams.forEach((s) => s.getTracks().forEach((t) => t.stop()));
    await r.ctx?.close().catch(() => null);
    await r.queue;
    const out = await finishRecording(meetingId, r.id, (Date.now() - r.t0) / 1000);
    rec.current = null;
    if ("error" in out) setError(out.error!);
    setState("termine");
    router.refresh();
  }

  async function importFile(file: File) {
    setError(null);
    if (!informed) { setError("Confirmez que les participants ont été informés de l'enregistrement."); return; }
    if (!/^(audio|video)\//.test(file.type)) { setError("Choisissez un fichier audio ou vidéo."); return; }
    if (file.size > 1024 * 1024 * 1024) { setError("Fichier trop volumineux (1 Go maximum)."); return; }
    const res = await startRecording(meetingId, file.type.startsWith("video/") ? "video" : "audio", "import", file.type, file.name, informed);
    if ("error" in res) { setError(res.error!); return; }
    setState("envoi"); setProgress(0);
    try {
      for (let seq = 0, off = 0; off < file.size; seq++, off += CHUNK) {
        await send(res.id!, seq, file.slice(off, off + CHUNK));
        setProgress(Math.min(100, Math.round((100 * (off + CHUNK)) / file.size)));
      }
      const out = await finishRecording(meetingId, res.id!, null);
      if ("error" in out) setError(out.error!);
    } catch (e) { setError(`Envoi interrompu : ${(e as Error).message}`); }
    setProgress(null); setState("termine"); router.refresh();
  }

  return (
    <div className="flex flex-col gap-3 text-sm" data-recorder={state}>
      {state === "enregistrement" ? (
        <div className="flex flex-wrap items-center gap-3 rounded-[12px] border border-danger/40 bg-danger-soft p-3">
          <span className="flex items-center gap-2 font-semibold text-danger"><span className="h-2.5 w-2.5 animate-pulse rounded-full bg-danger" />Enregistrement en cours</span>
          <span className="font-mono tabular-nums" data-elapsed>{fmt(elapsed)}</span>
          <span className="text-xs text-muted">{sent} morceau{sent > 1 ? "x" : ""} sauvegardé{sent > 1 ? "s" : ""}</span>
          <button type="button" onClick={() => void stop()} className="ml-auto h-9 rounded-[10px] bg-danger px-4 font-semibold text-white" data-stop>Arrêter</button>
        </div>
      ) : state === "envoi" ? (
        <p className="rounded-[12px] bg-bg p-3">Finalisation de l&apos;enregistrement{progress !== null ? ` : ${progress} %` : "…"}</p>
      ) : (<>
        <label className="flex items-start gap-2"><input type="checkbox" checked={informed} onChange={(e) => setInformed(e.target.checked)} data-informed />
          <span>Les participants ont été informés que la réunion est enregistrée (et de la durée de conservation).</span></label>
        <div className="flex flex-wrap items-center gap-2">
          <select value={mode} onChange={(e) => setMode(e.target.value as Mode)} className="h-10 rounded-[10px] border border-line-strong bg-surface px-3" aria-label="Source">
            <option value="salle">Son de la salle (micro de cet ordinateur)</option>
            <option value="visio_son">Visioconférence : son (onglet partagé + micro)</option>
            <option value="visio_video">Visioconférence : son et image</option>
          </select>
          <button type="button" onClick={() => void start()} className="h-10 rounded-[10px] bg-primary px-4 font-semibold text-white" data-start>● Enregistrer</button>
        </div>
        <label className="text-xs text-muted">Ou importer un enregistrement existant (téléphone, dictaphone) :
          <input type="file" accept="audio/*,video/*" className="mt-1 block text-sm" onChange={(e) => { const f = e.target.files?.[0]; if (f) void importFile(f); e.target.value = ""; }} data-import /></label>
        {state === "termine" && !error && <p className="text-ok" data-recorded>Enregistrement sauvegardé.</p>}
      </>)}
      {error && <p className="font-semibold text-danger" data-recorder-error>{error}</p>}
    </div>
  );
}
