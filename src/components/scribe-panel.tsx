"use client";
// Scribe d'ambiance : enregistre toute la consultation (accord du patient obligatoire), transcrit par tranches de 4 minutes,
// puis propose la note structurée et les codes. Le médecin insère chaque partie lui-même et relit avant d'enregistrer.
import { useEffect, useRef, useState } from "react";
import { acceptCode } from "@/app/(app)/assistant/actions";
import { recordAct } from "@/app/(app)/actes/actions";
import { noteToObservation, type ActSugg, type CodeSugg, type ScribeNote } from "@/lib/scribe";

const SLICE_S = 240;
type Ctx = { patientId: string; visitId: string | null; admissionId: string | null; back: string };

export function ScribePanel({ ctx }: { ctx: Ctx }) {
  const [consent, setConsent] = useState(false);
  const [state, setState] = useState<"idle" | "rec" | "busy">("idle");
  const [secs, setSecs] = useState(0);
  const [parts, setParts] = useState<string[]>([]);
  const [pending, setPending] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const [res, setRes] = useState<{ note: ScribeNote; codes: CodeSugg[]; acts: ActSugg[]; codingError: string | null } | null>(null);
  const [done, setDone] = useState<Set<string>>(new Set());
  const rec = useRef<MediaRecorder | null>(null), stream = useRef<MediaStream | null>(null), timer = useRef<ReturnType<typeof setInterval> | null>(null), n = useRef(0);
  const [supported, setSupported] = useState(false);
  useEffect(() => { setSupported(!!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== "undefined"); }, []);
  useEffect(() => () => { if (timer.current) clearInterval(timer.current); stream.current?.getTracks().forEach((t) => t.stop()); }, []);

  async function sendSlice(blob: Blob) {
    const k = ++n.current;
    setPending((p) => p + 1);
    const fd = new FormData(); fd.append("audio", blob, `partie-${k}`); fd.append("partie", String(k)); fd.append("consentement", "1");
    try {
      const r = await fetch("/api/ia/scribe", { method: "POST", body: fd });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      setParts((ps) => { const c = [...ps]; c[k - 1] = j.text; return c; });
    } catch (e) { setErr(`Partie ${k} : ${(e as Error).message}`); } finally { setPending((p) => p - 1); }
  }
  function newRecorder() {
    const r = new MediaRecorder(stream.current!, { audioBitsPerSecond: 24000 });
    r.ondataavailable = (e) => { if (e.data.size) void sendSlice(e.data); };
    r.start(); rec.current = r;
  }
  async function start() {
    setErr(null); setRes(null); setParts([]); n.current = 0;
    try { stream.current = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { setErr("Micro inaccessible : autorisez-le dans le navigateur."); return; }
    newRecorder(); setState("rec"); setSecs(0);
    timer.current = setInterval(() => setSecs((s) => { const v = s + 1; if (v % SLICE_S === 0) { rec.current?.stop(); newRecorder(); } return v; }), 1000);
  }
  function stop() {
    if (timer.current) clearInterval(timer.current);
    rec.current?.stop(); stream.current?.getTracks().forEach((t) => t.stop()); setState("idle");
  }
  async function draft(text?: string) {
    setState("busy"); setErr(null);
    try {
      const r = await fetch("/api/ia/scribe/note", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ transcript: text ?? parts.join("\n"), patientId: ctx.patientId }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      setRes(j);
    } catch (e) { setErr((e as Error).message); } finally { setState("idle"); }
  }
  function insert(field: string, text: string, key: string) {
    const el = document.querySelector<HTMLTextAreaElement | HTMLInputElement>(`[name="${field}"]`);
    if (!el || !text.trim()) return;
    el.value = el.value.trim() ? `${el.value.trim()}\n${text.trim()}` : text.trim();
    el.dispatchEvent(new Event("input", { bubbles: true }));
    setDone((d) => new Set(d).add(key));
  }
  const transcript = parts.filter(Boolean).join("\n");
  const mm = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;
  return (
    <div className="rounded-xl border border-line bg-surface p-4" data-scribe>
      <div className="mb-2 flex items-center justify-between"><h3 className="font-semibold">Scribe d’ambiance</h3><span className="text-xs text-muted">IA · rien n’est conservé</span></div>
      {!res && (<>
        <label className="mb-3 flex items-start gap-2 text-sm"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} disabled={state === "rec"} className="mt-1" data-consent />
          Le patient (ou son accompagnant) a accepté que la consultation soit enregistrée pour rédiger la note. L’enregistrement n’est pas conservé.</label>
        <div className="flex flex-wrap items-center gap-2">
          {state !== "rec" ? <button type="button" disabled={!consent || !supported || state === "busy"} onClick={start} className="rounded-lg bg-primary px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50" data-scribe-start>Démarrer l’écoute</button>
            : <button type="button" onClick={stop} className="rounded-lg bg-danger px-3 py-1.5 text-sm font-semibold text-white" data-scribe-stop>Arrêter ({mm})</button>}
          {transcript && state === "idle" && <button type="button" disabled={pending > 0} onClick={() => draft()} className="rounded-lg border border-line px-3 py-1.5 text-sm font-semibold" data-scribe-draft>{pending ? "Transcription en cours…" : "Rédiger la note"}</button>}
          {state === "busy" && <span className="text-sm text-muted">Rédaction de la note…</span>}
        </div>
        {!supported && <p className="mt-2 text-xs text-muted">Enregistrement impossible sur ce navigateur.</p>}
        {transcript && <details className="mt-3 text-sm"><summary className="cursor-pointer text-muted">Transcription ({parts.filter(Boolean).length} partie(s))</summary><p className="mt-1 whitespace-pre-wrap">{transcript}</p></details>}
        <details className="mt-2 text-xs text-muted"><summary className="cursor-pointer">Coller une transcription existante</summary>
          <textarea rows={3} className="mt-1 w-full rounded-lg border border-line p-2" data-scribe-paste id="scribe-paste" />
          <button type="button" onClick={() => draft((document.getElementById("scribe-paste") as HTMLTextAreaElement).value)} className="mt-1 rounded-lg border border-line px-2 py-1" data-scribe-paste-go>Rédiger depuis ce texte</button>
        </details>
      </>)}
      {err && <p className="mt-2 text-sm text-danger" data-scribe-error>{err}</p>}
      {res && (
        <div className="flex flex-col gap-3 text-sm" data-scribe-result>
          <p className="text-xs text-muted">Proposition à relire. Insérez ce qui est juste, corrigez dans le formulaire, puis enregistrez la consultation.</p>
          {res.note.points_a_verifier.length > 0 && <div className="rounded-lg bg-warning/10 p-2" data-verifier><b>À vérifier :</b> {res.note.points_a_verifier.join(" ; ")}</div>}
          <Block title="Observations (motif, anamnèse, examen, conduite)" text={noteToObservation(res.note)} done={done.has("obs")} onInsert={() => insert("notes", noteToObservation(res.note), "obs")} k="obs" />
          <Block title="Diagnostic en clair" text={res.note.diagnostic} done={done.has("dg")} onInsert={() => insert("diagnosis", res.note.diagnostic, "dg")} k="dg" />
          <Block title="Ordonnance" text={res.note.ordonnance} done={done.has("rx")} onInsert={() => insert("prescription", res.note.ordonnance, "rx")} k="rx" />
          <div><b>Codes CIM-10 proposés</b>
            {res.codes.length === 0 ? <p className="text-muted">{res.codingError ?? "Aucun code proposé."}</p> : (
              <ul className="mt-1 flex flex-col gap-1">{res.codes.map((c) => (
                <li key={c.code} className="flex items-center justify-between gap-2" data-scribe-code={c.code}><span><b className="font-mono">{c.code}</b> {c.label}<span className="block text-xs text-muted">{c.evidence}</span></span>
                  <form action={acceptCode.bind(null, ctx, { ...c, score: 0.8 })}><button className="rounded border border-line px-2 py-0.5 text-xs">Ajouter</button></form></li>))}</ul>)}
          </div>
          {res.acts.length > 0 && <div><b>Actes réalisés</b>
            <ul className="mt-1 flex flex-col gap-1">{res.acts.map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-2" data-scribe-act={a.code}><span>{a.label}<span className="block text-xs text-muted">{a.evidence}</span></span>
                <form action={recordAct.bind(null, { ...ctx })}><input type="hidden" name="act" value={a.id} /><input type="hidden" name="qty" value="1" /><input type="hidden" name="note" value="Proposé par le scribe IA" /><button className="rounded border border-line px-2 py-0.5 text-xs">Facturer</button></form></li>))}</ul></div>}
          <button type="button" onClick={() => { setRes(null); setParts([]); setDone(new Set()); }} className="self-start text-xs text-primary">Nouvelle écoute</button>
        </div>)}
    </div>
  );
}

function Block({ title, text, done, onInsert, k }: { title: string; text: string; done: boolean; onInsert: () => void; k: string }) {
  if (!text?.trim()) return null;
  return (
    <div data-block={k}><div className="flex items-center justify-between"><b>{title}</b>
      <button type="button" onClick={onInsert} disabled={done} className="rounded border border-line px-2 py-0.5 text-xs disabled:opacity-50" data-insert={k}>{done ? "Inséré" : "Insérer"}</button></div>
      <p className="whitespace-pre-wrap">{text}</p></div>
  );
}
