"use client";
import { useActionState } from "react";
import { Submit } from "@/components/submit";
import type { EnableState } from "./actions";

export function EnableForm({ action, hasPhone, renew }: { action: (s: EnableState, f: FormData) => Promise<EnableState>; hasPhone: boolean; renew: boolean }) {
  const [state, run] = useActionState(action, null);
  return (
    <div className="flex flex-col gap-3">
      {state?.error && <p className="rounded-lg bg-danger-soft p-3 text-sm text-danger">{state.error}</p>}
      {state?.code && (
        <div className="rounded-xl border-2 border-primary bg-primary/5 p-4" data-code-portail>
          <p className="text-sm">Code d&apos;accès à remettre au patient (affiché une seule fois) :</p>
          <p className="my-2 font-mono text-3xl font-bold tracking-widest" data-code>{state.code}</p>
          <p className="text-xs text-muted">{state.sms ? "Il a aussi été envoyé par SMS. " : ""}Le patient se connecte sur /portail avec son numéro de dossier et ce code.</p>
        </div>
      )}
      <form action={run} className="flex flex-col gap-3">
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="sms" defaultChecked={hasPhone} disabled={!hasPhone} className="h-4 w-4" /> Envoyer le code par SMS {hasPhone ? "" : "(aucun numéro enregistré)"}</label>
        <div><Submit pendingText="Génération…">{renew ? "Générer un nouveau code (l'ancien est désactivé)" : "Ouvrir l'accès au portail"}</Submit></div>
      </form>
    </div>
  );
}
