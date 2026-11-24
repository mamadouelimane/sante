"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { deleteFingerprint, enrollFingerprint, fingerprintTemplate } from "./actions";

type Props = { patientId: string; mode: "simulation" | "agent"; agentUrl: string; enrolled: { finger: string; simulated: boolean; enrolled_at: string } | null };
const FINGER: Record<string, string> = { pouce_droit: "Pouce droit", index_droit: "Index droit", pouce_gauche: "Pouce gauche", index_gauche: "Index gauche" };

/** Protocole de l'agent local : POST /capture { doigt } → { template, quality } ; POST /verify { template } → { match, score }. */
async function agent(url: string, path: string, body: object) {
  const r = await fetch(url.replace(/\/$/, "") + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(30_000) })
    .catch(() => { throw new Error("Agent biométrique injoignable sur ce poste : vérifiez qu'il est installé et démarré"); });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.message ?? `Agent : HTTP ${r.status}`);
  return j;
}
const simTemplate = () => "SIMULATION-" + btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(48))));

export function BiometricPanel({ patientId, mode, agentUrl, enrolled }: Props) {
  const [finger, setFinger] = useState("index_droit"); const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState(""); const [err, setErr] = useState(""); const [result, setResult] = useState<null | boolean>(null);
  const router = useRouter();
  const sim = mode === "simulation";
  async function enroll() {
    setErr(""); setMsg(""); setBusy(true);
    try {
      const cap = sim ? { template: simTemplate(), quality: 80 } : await agent(agentUrl, "/capture", { doigt: finger });
      const r = await enrollFingerprint(patientId, finger, cap.template, cap.quality ?? null, sim);
      if ("error" in r && r.error) throw new Error(r.error);
      setMsg("Empreinte enregistrée."); router.refresh();
    } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  }
  async function verify() {
    setErr(""); setMsg(""); setResult(null); setBusy(true);
    try {
      const t = await fingerprintTemplate(patientId);
      if ("error" in t) throw new Error(t.error);
      const r = sim ? { match: true, score: 100 } : await agent(agentUrl, "/verify", { doigt: t.finger, format: t.format, template: t.template });
      setResult(!!r.match); setMsg(r.match ? `Identité confirmée (${FINGER[t.finger]}, score ${r.score ?? "—"})${sim ? " — SIMULATION" : ""}` : "L'empreinte ne correspond PAS à ce dossier.");
    } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  }
  async function remove() {
    if (!confirm("Supprimer l'empreinte enregistrée de ce patient ?")) return;
    const r = await deleteFingerprint(patientId);
    if ("error" in r && r.error) setErr(r.error); else router.refresh();
  }
  return (
    <div className="flex flex-col gap-3 text-sm" data-biometric={enrolled ? "enrolee" : "absente"}>
      {sim && <p className="rounded bg-warn-soft px-2 py-1 text-xs font-semibold text-warn">Mode simulation : aucune empreinte réelle n&apos;est lue (formation).</p>}
      {enrolled ? (
        <>
          <p>{FINGER[enrolled.finger]} enregistré le {new Date(enrolled.enrolled_at).toLocaleDateString("fr-FR")}{enrolled.simulated ? " (simulation)" : ""}.</p>
          <div className="flex flex-wrap gap-2">
            <button className="rounded-lg bg-primary px-3 py-1.5 font-semibold text-white disabled:opacity-50" disabled={busy} onClick={verify} data-verify-finger>Vérifier l&apos;identité</button>
            <button className="text-xs text-danger underline" onClick={remove}>Supprimer</button>
          </div>
        </>
      ) : (
        <>
          <select className="rounded-lg border border-line px-2 py-1.5" value={finger} onChange={(e) => setFinger(e.target.value)} name="finger">{Object.entries(FINGER).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          <label className="flex items-start gap-2 text-xs"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} name="consent" />Le patient (ou son représentant) a été informé et accepte l&apos;enregistrement de son empreinte pour l&apos;identifier lors de ses prochaines venues.</label>
          <button className="w-fit rounded-lg bg-primary px-3 py-1.5 font-semibold text-white disabled:opacity-50" disabled={busy || !consent} onClick={enroll} data-enroll-finger>Enregistrer l&apos;empreinte</button>
        </>
      )}
      {(msg || err) && <p className={err || result === false ? "font-semibold text-danger" : "text-ok"} data-biometric-status>{err || msg}</p>}
    </div>
  );
}
