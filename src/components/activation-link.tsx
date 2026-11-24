"use client";
import { useState } from "react";

/** Lien d'activation à transmettre une seule fois (WhatsApp, SMS, e-mail). */
export function ActivationLink({ link, who }: { link: string; who: string }) {
  const [copied, setCopied] = useState(false);
  const wa = `https://wa.me/?text=${encodeURIComponent(`Bonjour, voici votre lien personnel pour activer votre compte Gravity Santé (valable 72 heures, à usage unique) : ${link}`)}`;
  return (
    <div className="mb-6 rounded-[var(--radius-card)] border border-ok/40 bg-ok-soft p-4" data-activation-link>
      <div className="font-semibold">Lien d&apos;activation pour {who}</div>
      <p className="mt-1 text-sm text-muted">Transmettez-le à la personne par un canal sûr. Il est valable 72 heures, ne sert qu&apos;une fois, et ne sera plus affiché ensuite.</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <code className="min-w-0 flex-1 break-all rounded-lg border border-line bg-surface px-3 py-2 text-xs" data-link>{link}</code>
        <button type="button" className="rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-white" onClick={async () => { await navigator.clipboard.writeText(link); setCopied(true); }}>{copied ? "Copié" : "Copier"}</button>
        <a href={wa} target="_blank" rel="noreferrer" className="rounded-lg border border-line bg-surface px-3 py-2 text-sm font-semibold">Envoyer par WhatsApp</a>
      </div>
    </div>
  );
}
