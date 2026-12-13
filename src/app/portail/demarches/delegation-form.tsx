"use client";

import { useActionState } from "react";
import { createDelegation } from "./actions";

export function DelegationForm({ appointments }: { appointments: { id: string; label: string }[] }) {
  const [result, action, pending] = useActionState(createDelegation, {});
  return <div className="space-y-3">
    {result.code && <div role="status" className="rounded-lg border border-line p-3">
      <p>Remettez ce code privé à la personne de confiance. Le code s’affiche une seule fois.</p>
      <input readOnly aria-label="Code privé de l’accompagnant" value={result.code}
        className="w-full rounded border border-line p-2 font-mono text-sm" onFocus={(event) => event.currentTarget.select()} />
    </div>}
    {result.error && <p role="alert">Création impossible. Vérifiez le rendez-vous et les accès déjà actifs.</p>}
    <form action={action} className="grid gap-3">
      <label>Nom ou repère de l’accompagnant<input name="label" required maxLength={80} className="block w-full rounded border border-line p-2" /></label>
      <label>Rendez-vous autorisé<select name="appointment" required className="block w-full rounded border border-line p-2">
        {appointments.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
      </select></label>
      <button disabled={pending} className="justify-self-start rounded bg-primary px-3 py-2 font-semibold text-white">Créer un code d’accès</button>
    </form>
  </div>;
}
