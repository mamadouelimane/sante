"use client";

import { useActionState } from "react";
import { dateTimeFr } from "@/lib/format";
import { readDelegation } from "./actions";

export function AccessForm() {
  const [result, action, pending] = useActionState(readDelegation, {});
  return <>
    <form action={action} className="grid gap-3">
      <label>Code privé<input name="code" required maxLength={48} autoComplete="off" spellCheck={false} className="block w-full rounded border border-line p-2" /></label>
      <button disabled={pending} className="rounded bg-primary px-3 py-2 font-semibold text-white">Consulter le rendez-vous partagé</button>
    </form>
    {result.error && <p role="alert">Code introuvable, révoqué ou expiré.</p>}
    {result.appointment && <div role="status" className="rounded border border-line p-3">
      <p className="font-semibold">{result.appointment.establishment}</p>
      {result.appointment.department && <p>{result.appointment.department}</p>}
      <p>Le {dateTimeFr(result.appointment.start_at)}</p>
    </div>}
  </>;
}
