"use client";
import { useActionState } from "react";
import { Submit } from "@/components/submit";
import type { UssdState } from "./actions";

export function UssdForm({ action, code, active, configured }: { action: (s: UssdState, f: FormData) => Promise<UssdState>; code: string; active: boolean; configured: boolean }) {
  const [state, run] = useActionState(action, null);
  return (
    <form action={run} className="flex flex-col gap-3">
      {state?.error && <p className="rounded-lg bg-danger-soft p-3 text-sm text-danger">{state.error}</p>}
      {state?.secret && (
        <div className="rounded-xl border-2 border-primary bg-primary/5 p-3 text-sm" data-cle-ussd>
          Clé à transmettre à l&apos;agrégateur USSD (affichée une seule fois) : <code className="break-all font-mono font-bold" data-cle>{state.secret}</code>
        </div>
      )}
      {state && !state.error && !state.secret && <p className="text-sm text-ok">Enregistré.</p>}
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-sm font-medium">Code de service<input name="service_code" defaultValue={code} placeholder="*123*45#" className="rounded-lg border border-line px-3 py-2 font-mono" /></label>
        <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" name="active" defaultChecked={active} className="h-4 w-4" /> Actif</label>
        <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" name="renew" defaultChecked={!configured} className="h-4 w-4" /> Générer une nouvelle clé</label>
        <Submit>Enregistrer</Submit>
      </div>
    </form>
  );
}
