"use client";
import { useState } from "react";

/** Propose un brouillon de réponse (IA) dans le champ « body » ; le soignant relit et corrige avant d'envoyer. */
export function ReplyDraft({ threadId }: { threadId: string }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  async function go() {
    setBusy(true); setMsg(null);
    try {
      const r = await fetch("/api/ia/reponse", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ threadId }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      const el = document.querySelector<HTMLTextAreaElement>('[data-repondre] textarea[name="body"]');
      if (el) { el.value = j.text; el.focus(); }
      setMsg("Brouillon inséré : relisez-le et corrigez-le avant d'envoyer.");
    } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  }
  return (
    <div className="flex items-center gap-3 text-sm">
      <button type="button" onClick={go} disabled={busy} className="rounded-lg border border-line px-3 py-1.5 font-semibold disabled:opacity-50" data-draft>{busy ? "Rédaction…" : "Proposer une réponse (IA)"}</button>
      {msg && <span className="text-muted" data-draft-msg>{msg}</span>}
    </div>
  );
}
