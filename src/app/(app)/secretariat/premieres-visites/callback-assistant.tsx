"use client";

import { useActionState } from "react";
import { suggestCallback } from "./actions";

export function CallbackAssistant() {
  const [result, ask, pending] = useActionState(suggestCallback, null);
  return (
    <form action={ask} className="mb-5 rounded-xl border border-line p-4">
      <button className="btn btn-ink" disabled={pending}>{pending ? "Préparation…" : "Assistant IA · Préparer un appel"}</button>
      {result && <p role="status" className="mt-3 whitespace-pre-line"><strong>{result.generated ? "Suggestion à relire" : "Trame standard"}.</strong> {result.text}</p>}
    </form>
  );
}
