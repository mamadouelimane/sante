"use client";
import Link from "next/link";
import { useActionState, useState } from "react";
import { Button, Field, Input, Notice } from "@/components/ui";
import { Submit } from "@/components/submit";
import { confirmTotp, enrollTotp, type EnrollState } from "../../mfa-actions";

export function Enroll() {
  const [start, setStart] = useState<EnrollState | null>(null);
  const [state, action] = useActionState(confirmTotp, {} as EnrollState);
  if (state.done) return <Notice tone="ok">Double authentification activée. <Link className="font-semibold underline" href="/">Continuer</Link></Notice>;
  if (!start) return <Button type="button" onClick={async () => setStart(await enrollTotp())}>Activer la double authentification</Button>;
  if (start.error) return <Notice tone="danger">{start.error}</Notice>;
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm">1. Scannez ce code avec Google Authenticator ou Microsoft Authenticator.</p>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={start.qr} alt="QR code de la double authentification" className="h-44 w-44 self-center rounded-lg border border-line bg-white p-2" />
      <p className="text-xs text-muted">Ou saisissez la clé : <code data-secret className="break-all font-mono">{start.secret}</code></p>
      <form action={action} className="flex flex-col gap-3">
        <input type="hidden" name="factorId" value={start.factorId} />
        {state.error && <Notice tone="danger">{state.error}</Notice>}
        <Field label="2. Code à 6 chiffres affiché"><Input name="code" inputMode="numeric" required /></Field>
        <Submit>Confirmer</Submit>
      </form>
    </div>
  );
}
